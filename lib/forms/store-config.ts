/**
 * Which abuse-control backend is in use.
 * - RATE_LIMIT_STORE=memory | postgres | upstash picks one explicitly;
 * - otherwise Upstash when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are both set;
 * - otherwise Postgres when running on Vercel (VERCEL=1, serverless: memory would be per cold instance);
 * - otherwise memory (local dev, `next start`, tests).
 */
export type StoreKind = "memory" | "postgres" | "upstash";

export function storeKind(env: Record<string, string | undefined> = process.env): StoreKind {
  const forced = env.RATE_LIMIT_STORE?.trim().toLowerCase();
  if (forced === "memory" || forced === "postgres" || forced === "upstash") return forced;
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) return "upstash";
  if (env.VERCEL) return "postgres";
  return "memory";
}
