/**
 * Per-IP fixed-window rate limiter backed by an in-memory LRU Map.
 * NOTE: state is per server instance (not shared across replicas/serverless invocations). It is a
 * best-effort abuse brake; put a shared limiter (edge/WAF/Redis) in front for multi-instance deployments.
 */
export interface RateLimiter {
  /** Records an attempt; returns true when it is allowed. */
  hit(key: string, now?: number): boolean;
  size(): number;
}

export function createRateLimiter({ limit, windowMs, maxKeys = 5000 }: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const map = new Map<string, { start: number; count: number }>();
  return {
    hit(key, now = Date.now()) {
      let e = map.get(key);
      if (e && now - e.start >= windowMs) e = undefined;
      if (!e) e = { start: now, count: 0 };
      e.count += 1;
      map.delete(key); // re-insert → most recently used last
      map.set(key, e);
      while (map.size > maxKeys) {
        const oldest = map.keys().next().value;
        if (oldest === undefined) break;
        map.delete(oldest);
      }
      return e.count <= limit;
    },
    size: () => map.size,
  };
}
