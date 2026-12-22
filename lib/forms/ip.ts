/**
 * Rate-limit bucket key for a request.
 * Server actions cannot read the socket address, and `x-forwarded-for` is client-controlled unless a proxy
 * overwrites/appends it. So:
 * - TRUST_PROXY unset/0 → ONE shared bucket per form (nothing client-supplied is trusted);
 * - TRUST_PROXY=N (number of proxy hops you operate, "true" = 1) → the platform `x-real-ip` header if the
 *   proxy sets it, else the hop N from the right of `x-forwarded-for` (the first one not added by your proxies
 *   is the client; anything further left is attacker-controlled).
 */
export const SHARED_BUCKET = "shared";

export function trustedHops(env: string | undefined): number {
  if (!env) return 0;
  if (env.trim().toLowerCase() === "true") return 1;
  const n = Number(env);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export function rateLimitKey(opts: { trustProxy: string | undefined; xForwardedFor: string | null; xRealIp: string | null }): string {
  const hops = trustedHops(opts.trustProxy);
  if (!hops) return SHARED_BUCKET;
  const real = opts.xRealIp?.trim();
  if (real) return real;
  const chain = (opts.xForwardedFor ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const client = chain[chain.length - hops];
  return client || SHARED_BUCKET;
}
