import { getEnv } from "@/lib/env";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** Allowed origins come ONLY from configuration (never from the request's own URL/Host), plus localhost dev ports outside production. */
function allowedOrigins(): Set<string> {
  const out = new Set<string>();
  const env = getEnv();
  for (const u of [env.BETTER_AUTH_URL, env.SITE_URL]) {
    try {
      out.add(new URL(u).origin);
    } catch {
      /* ignore malformed */
    }
  }
  if (process.env.NODE_ENV !== "production") for (const p of [3000, 3100, 3200]) out.add(`http://localhost:${p}`);
  return out;
}

/**
 * CSRF defence for mutating admin API routes, on top of Better Auth's SameSite=Lax cookies:
 *  - the request must carry `Content-Type: application/json` (a cross-site form post cannot), unless it has no body
 *  - `Origin` (or, failing that, `Sec-Fetch-Site: same-origin`) must match this site.
 * Returns an error Response, or null when the request is acceptable.
 */
export function checkSameOrigin(req: Request): Response | null {
  if (SAFE.has(req.method)) return null;
  const deny = (m: string) => Response.json({ error: m }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const origin = req.headers.get("origin");
  const allowed = allowedOrigins();
  if (origin) {
    if (!allowed.has(origin)) return deny("Cross-origin request blocked.");
  } else if (req.headers.get("sec-fetch-site") !== "same-origin") {
    return deny("Missing Origin header.");
  }
  const len = req.headers.get("content-length");
  const hasBody = (len !== null && Number(len) > 0) || req.headers.has("transfer-encoding");
  if (hasBody && !/^application\/json(\s*;|$)/i.test(req.headers.get("content-type") ?? "")) {
    return deny("Content-Type must be application/json.");
  }
  return null;
}
