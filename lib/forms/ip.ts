/**
 * Rate-limit bucket key for a request.
 * Server actions cannot read the socket address, and every client-supplied header is spoofable unless a proxy
 * you operate appends to it. So:
 * - TRUST_PROXY unset/0 → ONE shared bucket per form (nothing client-supplied is trusted);
 * - TRUST_PROXY=N (number of proxy hops you operate, "true" = 1) → the Nth hop from the RIGHT of
 *   `x-forwarded-for` (each trusted proxy appends the address it saw; anything further left is attacker-controlled).
 * `x-real-ip` is deliberately never used: unlike XFF it is not appended, so behind a default nginx a client can set it.
 */
export const SHARED_BUCKET = "shared";

export function trustedHops(env: string | undefined): number {
  if (!env) return 0;
  if (env.trim().toLowerCase() === "true") return 1;
  const n = Number(env);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export function rateLimitKey(opts: { trustProxy: string | undefined; xForwardedFor: string | null }): string {
  const hops = trustedHops(opts.trustProxy);
  if (!hops) return SHARED_BUCKET;
  const chain = (opts.xForwardedFor ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const client = chain[chain.length - hops];
  return client || SHARED_BUCKET;
}
