import { getEnv } from "@/lib/env";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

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
  const allowed = new Set<string>([new URL(req.url).origin]);
  try {
    allowed.add(new URL(getEnv().BETTER_AUTH_URL).origin);
  } catch {
    /* env not configured: request origin only */
  }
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
