import { sql, type SQL } from "drizzle-orm";
import type { NonceStore } from "./guard";
import type { RateLimiter } from "./ratelimit";

/**
 * Shared (cross-instance) backends for the form rate limiters and the single-use nonce store.
 * Postgres is the default shared backend (no extra service); Upstash Redis (REST) is used when its env vars are set.
 * Both pieces of state are abuse brakes: a store outage must not take the forms down, so limiters fail OPEN (logged),
 * while the nonce claim fails CLOSED (an un-recorded nonce would allow replay), which the form reports as a normal failure.
 */
export type SqlExec = (query: SQL) => Promise<unknown>;
const rowsOf = (r: unknown): Array<Record<string, unknown>> => (Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? []));

/** ~2% of calls also delete expired rows, so the tables stay small without a cron. */
const PRUNE_ODDS = 0.02;

export function pgRateLimiter(exec: SqlExec, { name, limit, windowMs }: { name: string; limit: number; windowMs: number }): RateLimiter {
  return {
    async hit(key, now = Date.now()) {
      try {
        const k = `${name}:${key}`;
        const exp = now + windowMs;
        // One atomic upsert: a new or expired window restarts at 1, otherwise the counter increments.
        const r = rowsOf(
          await exec(sql`
            INSERT INTO form_rate_limits AS f (key, count, expires_at) VALUES (${k}, 1, ${exp})
            ON CONFLICT (key) DO UPDATE SET
              count = CASE WHEN f.expires_at <= ${now} THEN 1 ELSE f.count + 1 END,
              expires_at = CASE WHEN f.expires_at <= ${now} THEN ${exp} ELSE f.expires_at END
            RETURNING count`),
        );
        if (Math.random() < PRUNE_ODDS) void exec(sql`DELETE FROM form_rate_limits WHERE expires_at < ${now}`).catch(() => undefined);
        return Number(r[0]?.count ?? 1) <= limit;
      } catch (e) {
        console.error("rate limit store unavailable (allowing the request)", (e as Error).message);
        return true;
      }
    },
  };
}

export function pgNonceStore(exec: SqlExec, ttlMs: number): NonceStore {
  return {
    async has(nonce, now = Date.now()) {
      return rowsOf(await exec(sql`SELECT 1 AS x FROM form_nonces WHERE nonce = ${nonce} AND expires_at > ${now}`)).length > 0;
    },
    async claim(nonce, now = Date.now()) {
      // Inserts, or takes over an EXPIRED row; returns a row only when this caller won.
      const r = rowsOf(
        await exec(sql`
          INSERT INTO form_nonces AS n (nonce, expires_at) VALUES (${nonce}, ${now + ttlMs})
          ON CONFLICT (nonce) DO UPDATE SET expires_at = EXCLUDED.expires_at WHERE n.expires_at <= ${now}
          RETURNING nonce`),
      );
      if (Math.random() < PRUNE_ODDS) void exec(sql`DELETE FROM form_nonces WHERE expires_at < ${now}`).catch(() => undefined);
      return r.length > 0;
    },
    async delete(nonce) {
      await exec(sql`DELETE FROM form_nonces WHERE nonce = ${nonce}`);
    },
  };
}

/* ---------- Upstash Redis (REST; no client dependency) ---------- */
type Cmd = Array<string | number>;
export function upstash(url: string, token: string, fetcher: typeof fetch = fetch) {
  const call = async (cmds: Cmd[]): Promise<unknown[]> => {
    const res = await fetcher(`${url.replace(/\/$/, "")}/pipeline`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(cmds), cache: "no-store" });
    if (!res.ok) throw new Error(`Upstash ${res.status}`);
    return ((await res.json()) as Array<{ result?: unknown; error?: string }>).map((r) => {
      if (r.error) throw new Error(r.error);
      return r.result;
    });
  };
  const limiter = ({ name, limit, windowMs }: { name: string; limit: number; windowMs: number }): RateLimiter => ({
    async hit(key) {
      try {
        const k = `elivatr:rl:${name}:${key}`;
        const [count] = await call([["INCR", k], ["PEXPIRE", k, windowMs, "NX"]]);
        return Number(count) <= limit;
      } catch (e) {
        console.error("rate limit store unavailable (allowing the request)", (e as Error).message);
        return true;
      }
    },
  });
  const nonces = (ttlMs: number): NonceStore => ({
    async has(nonce) {
      return Number((await call([["EXISTS", `elivatr:nonce:${nonce}`]]))[0]) === 1;
    },
    async claim(nonce) {
      return (await call([["SET", `elivatr:nonce:${nonce}`, "1", "NX", "PX", ttlMs]]))[0] === "OK";
    },
    async delete(nonce) {
      await call([["DEL", `elivatr:nonce:${nonce}`]]);
    },
  });
  return { limiter, nonces };
}
