import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Signed form token: `<kind>.<nonce>.<issuedAtMs>.<hmac>` (HMAC over kind, nonce and timestamp).
 * - min-time: rejects submissions faster than a human can fill the form;
 * - kind-bound: a contact token is not valid for the career form;
 * - single use: the nonce is claimed in a short-lived store (in-memory by default, Postgres/Redis when shared) before a submission is sent.
 */
/** Minimum time between rendering the form and submitting it. FORM_MIN_FILL_MS lets the e2e server widen the window so the "too fast" test cannot flake. */
export const MIN_FILL_MS = (() => { const n = Number(process.env.FORM_MIN_FILL_MS); return Number.isFinite(n) && n >= 0 && process.env.FORM_MIN_FILL_MS ? n : 3_000; })();
export const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export type FormKind = "contact" | "career";

const sign = (secret: string, kind: string, nonce: string, ts: string) =>
  createHmac("sha256", secret).update(`form:${kind}:${nonce}:${ts}`).digest("hex");

export function makeToken(secret: string, kind: FormKind, now = Date.now(), nonce = randomBytes(12).toString("hex")): string {
  const ts = String(now);
  return `${kind}.${nonce}.${ts}.${sign(secret, kind, nonce, ts)}`;
}

export type TokenVerdict = "ok" | "too-fast" | "invalid" | "expired" | "replayed";

interface Parsed {
  kind: string;
  nonce: string;
  ts: string;
  mac: string;
}
function parse(token: unknown): Parsed | null {
  if (typeof token !== "string") return null;
  const [kind, nonce, ts, mac] = token.split(".");
  if (!kind || !nonce || !ts || !mac || !/^[0-9a-f]{8,64}$/.test(nonce) || !/^\d{10,16}$/.test(ts)) return null;
  return { kind, nonce, ts, mac };
}

export const tokenNonce = (token: unknown) => parse(token)?.nonce ?? null;

/**
 * Used-nonce store. Async so it can be shared across serverless instances (Postgres / Redis, lib/forms/shared-store.ts);
 * the default is in-memory with TTL (expired entries are swept on every call; size-bounded).
 */
export interface NonceStore {
  has(nonce: string, now?: number): Promise<boolean>;
  /** Atomically records the nonce; false when it was already recorded (and not expired). This is the single-use gate. */
  claim(nonce: string, now?: number): Promise<boolean>;
  delete(nonce: string): Promise<void>;
}
export interface MemoryNonceStore extends NonceStore {
  size(): number;
}
export function createNonceStore(ttlMs = MAX_AGE_MS, maxEntries = 10_000): MemoryNonceStore {
  const m = new Map<string, number>(); // nonce → expiry
  const sweep = (now: number) => {
    for (const [k, exp] of m) {
      if (exp > now && m.size <= maxEntries) break; // insertion order ≈ expiry order
      m.delete(k);
    }
  };
  const live = (nonce: string, now: number) => {
    sweep(now);
    const exp = m.get(nonce);
    return exp !== undefined && exp > now;
  };
  return {
    async has(nonce, now = Date.now()) {
      return live(nonce, now);
    },
    async claim(nonce, now = Date.now()) {
      if (live(nonce, now)) return false;
      m.set(nonce, now + ttlMs);
      return true;
    },
    async delete(nonce) {
      m.delete(nonce);
    },
    size: () => m.size,
  };
}

/** Signature, kind, min-time and expiry. Pure and synchronous; replay is checked separately (checkToken) because the nonce store is async. */
export function verifyToken(secret: string, token: unknown, kind: FormKind, now = Date.now(), minMs = MIN_FILL_MS): TokenVerdict {
  const p = parse(token);
  if (!p || p.kind !== kind) return "invalid";
  const expected = Buffer.from(sign(secret, p.kind, p.nonce, p.ts));
  const given = Buffer.from(p.mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = now - Number(p.ts);
  if (age < 0 || age < minMs) return "too-fast";
  if (age > MAX_AGE_MS) return "expired";
  return "ok";
}

/** verifyToken plus the single-use check against the (possibly shared) nonce store. */
export async function checkToken(secret: string, token: unknown, kind: FormKind, now = Date.now(), nonces?: NonceStore, minMs = MIN_FILL_MS): Promise<TokenVerdict> {
  const v = verifyToken(secret, token, kind, now, minMs);
  if (v !== "ok" || !nonces) return v;
  return (await nonces.has(parse(token)!.nonce, now)) ? "replayed" : "ok";
}

/** Honeypot: a visually hidden field real users never fill. */
export const HONEYPOT_FIELD = "hp_confirm";
export const TOKEN_FIELD = "form_token";
export const isHoneypotFilled = (value: unknown) => typeof value === "string" && value.trim() !== "";
