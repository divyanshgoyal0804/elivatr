/**
 * Postgres-backed limiter / nonce store against the isolated elivatr_test DB (migrations applied here, idempotent),
 * plus the Upstash REST client against a fake fetch, plus the backend switch.
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pgNonceStore, pgRateLimiter, upstash } from "@/lib/forms/shared-store";
import { storeKind } from "@/lib/forms/store-config";

config({ path: [".env.local", ".env"] });
const URL_ = process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test";
const client = postgres(URL_, { max: 4 });
const db = drizzle(client);
const exec = (q: Parameters<typeof db.execute>[0]) => db.execute(q);
const run = `t${Date.now()}`;

beforeAll(async () => { await migrate(db, { migrationsFolder: "drizzle" }); });
afterAll(async () => { await client`delete from form_rate_limits where key like ${run + "%"}`; await client`delete from form_nonces where nonce like ${run + "%"}`; await client.end(); });

describe("pgRateLimiter", () => {
  it("counts per key across separate limiter instances (as separate serverless instances would)", async () => {
    const mk = () => pgRateLimiter(exec, { name: `${run}a`, limit: 2, windowMs: 1000 });
    const [a, b] = [mk(), mk()];
    expect([await a.hit("ip", 0), await b.hit("ip", 1), await a.hit("ip", 2)]).toEqual([true, true, false]);
    expect(await a.hit("other", 3)).toBe(true);
    expect(await b.hit("ip", 1001)).toBe(true); // window elapsed → restarts
  });
  it("is atomic under concurrency", async () => {
    const l = pgRateLimiter(exec, { name: `${run}c`, limit: 5, windowMs: 60_000 });
    const res = await Promise.all(Array.from({ length: 20 }, () => l.hit("burst", 10)));
    expect(res.filter(Boolean)).toHaveLength(5);
  });
  it("fails open when the store errors", async () => {
    const l = pgRateLimiter(async () => { throw new Error("db down"); }, { name: "x", limit: 1, windowMs: 1000 });
    expect(await l.hit("k")).toBe(true);
  });
});

describe("pgNonceStore", () => {
  it("a nonce can be claimed once across instances, until it expires; delete releases it", async () => {
    const [a, b] = [pgNonceStore(exec, 1000), pgNonceStore(exec, 1000)];
    const n = `${run}n1`;
    expect(await a.claim(n, 0)).toBe(true);
    expect(await b.claim(n, 10)).toBe(false);
    expect(await b.has(n, 10)).toBe(true);
    expect(await b.has(n, 1001)).toBe(false);
    expect(await b.claim(n, 1001)).toBe(true); // expired row is taken over
    await a.delete(n);
    expect(await a.claim(n, 1002)).toBe(true);
  });
  it("concurrent claims: exactly one winner", async () => {
    const s = pgNonceStore(exec, 60_000);
    const res = await Promise.all(Array.from({ length: 10 }, () => s.claim(`${run}n2`, 5)));
    expect(res.filter(Boolean)).toHaveLength(1);
  });
});

describe("upstash REST client", () => {
  function fake() {
    const kv = new Map<string, number | string>();
    const calls: unknown[] = [];
    const f = (async (url: string, init: RequestInit) => {
      expect(url).toBe("https://r.example/pipeline");
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
      const cmds = JSON.parse(init.body as string) as Array<Array<string | number>>;
      calls.push(cmds);
      const out = cmds.map(([c, k, ...rest]) => {
        const key = String(k);
        if (c === "INCR") { const v = Number(kv.get(key) ?? 0) + 1; kv.set(key, v); return { result: v }; }
        if (c === "PEXPIRE") return { result: 1 };
        if (c === "SET") { if (rest.includes("NX") && kv.has(key)) return { result: null }; kv.set(key, "1"); return { result: "OK" }; }
        if (c === "EXISTS") return { result: kv.has(key) ? 1 : 0 };
        if (c === "DEL") { kv.delete(key); return { result: 1 }; }
        return { error: "unknown" };
      });
      return new Response(JSON.stringify(out));
    }) as unknown as typeof fetch;
    return { f, calls };
  }
  it("limits and claims", async () => {
    const { f } = fake();
    const u = upstash("https://r.example/", "tok", f);
    const l = u.limiter({ name: "c", limit: 2, windowMs: 1000 });
    expect([await l.hit("k"), await l.hit("k"), await l.hit("k")]).toEqual([true, true, false]);
    const n = u.nonces(1000);
    expect([await n.claim("x"), await n.claim("x")]).toEqual([true, false]);
    expect(await n.has("x")).toBe(true);
    await n.delete("x");
    expect(await n.has("x")).toBe(false);
  });
  it("limiter fails open on a transport error", async () => {
    const u = upstash("https://r.example", "tok", (async () => new Response("no", { status: 500 })) as unknown as typeof fetch);
    expect(await u.limiter({ name: "c", limit: 1, windowMs: 1 }).hit("k")).toBe(true);
  });
});

describe("storeKind", () => {
  it("memory by default; postgres on Vercel; upstash when configured; explicit override wins", () => {
    expect(storeKind({})).toBe("memory");
    expect(storeKind({ VERCEL: "1" })).toBe("postgres");
    expect(storeKind({ VERCEL: "1", UPSTASH_REDIS_REST_URL: "u", UPSTASH_REDIS_REST_TOKEN: "t" })).toBe("upstash");
    expect(storeKind({ UPSTASH_REDIS_REST_URL: "u" })).toBe("memory"); // both vars required
    expect(storeKind({ VERCEL: "1", RATE_LIMIT_STORE: "memory" })).toBe("memory");
    expect(storeKind({ RATE_LIMIT_STORE: "postgres" })).toBe("postgres");
  });
});
