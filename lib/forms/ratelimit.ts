/**
 * Per-key fixed-window rate limiting behind one async interface.
 * - `createRateLimiter` (default; local dev, tests): in-memory LRU, per process.
 * - shared backends (lib/forms/shared-store.ts: Postgres or Upstash Redis) for serverless/multi-instance hosting,
 *   where in-memory state would be per cold instance and therefore useless as an abuse brake.
 */
export interface RateLimiter {
  /** Records an attempt; resolves true when it is allowed. */
  hit(key: string, now?: number): Promise<boolean>;
}

export interface MemoryRateLimiter extends RateLimiter {
  size(): number;
}

export function createRateLimiter({ limit, windowMs, maxKeys = 5000 }: { limit: number; windowMs: number; maxKeys?: number }): MemoryRateLimiter {
  const map = new Map<string, { start: number; count: number }>();
  return {
    async hit(key, now = Date.now()) {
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
