import { createHmac, timingSafeEqual } from "node:crypto";

/** Min-time token: `<issuedAtMs>.<hmac>`. Rejects submissions that come back faster than a human can fill the form. */
export const MIN_FILL_MS = 3_000;
export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const sign = (secret: string, ts: string) => createHmac("sha256", secret).update(`form:${ts}`).digest("hex");

export function makeToken(secret: string, now = Date.now()): string {
  const ts = String(now);
  return `${ts}.${sign(secret, ts)}`;
}

export type TokenVerdict = "ok" | "too-fast" | "invalid" | "expired";

export function verifyToken(secret: string, token: unknown, now = Date.now(), minMs = MIN_FILL_MS): TokenVerdict {
  if (typeof token !== "string") return "invalid";
  const [ts, mac] = token.split(".");
  if (!ts || !mac || !/^\d{10,16}$/.test(ts)) return "invalid";
  const expected = Buffer.from(sign(secret, ts));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = now - Number(ts);
  if (age < minMs) return "too-fast";
  if (age > MAX_AGE_MS) return "expired";
  return "ok";
}

/** Honeypot: a visually hidden field real users never fill. */
export const HONEYPOT_FIELD = "hp_confirm";
export const TOKEN_FIELD = "form_token";
export const isHoneypotFilled = (value: unknown) => typeof value === "string" && value.trim() !== "";
