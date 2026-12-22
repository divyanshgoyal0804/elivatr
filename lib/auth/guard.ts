import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { checkSameOrigin } from "@/lib/security/same-origin";

export const LOGIN_PATH = "/admin/login/";

export interface AdminSession {
  user: { id: string; email: string; name: string; role: string };
  sessionId: string;
}

export class AdminAuthError extends Error {
  constructor(public readonly status: 401 | 403 = 401) {
    super(status === 401 ? "Unauthorized" : "Forbidden");
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const res = await getAuth().api.getSession({ headers: await headers() });
  if (!res?.user) return null;
  const role = (res.user as { role?: string }).role;
  if (role !== "admin") return null;
  return { user: { id: res.user.id, email: res.user.email, name: res.user.name, role }, sessionId: res.session.id };
}

/**
 * Server-side guard. Call it at the top of EVERY admin page, server action and API route.
 * - default ("redirect", for pages and actions): redirects anonymous users to the login page.
 * - "throw" (API routes): throws AdminAuthError(401); wrap handlers with `withAdminApi`.
 */
export async function requireAdmin(mode: "redirect" | "throw" = "redirect"): Promise<AdminSession> {
  const s = await getAdminSession();
  if (s) return s;
  if (mode === "throw") throw new AdminAuthError(401);
  redirect(LOGIN_PATH);
}

/** Wraps an API route handler: mutating requests must be same-origin JSON (CSRF), anonymous → 401 JSON, no body leakage. */
export function withAdminApi<A extends unknown[]>(
  handler: (session: AdminSession, ...args: A) => Promise<Response> | Response,
) {
  return async (...args: A): Promise<Response> => {
    try {
      const first = args[0];
      if (first instanceof Request) {
        const blocked = checkSameOrigin(first);
        if (blocked) return blocked;
      }
      const session = await requireAdmin("throw");
      return await handler(session, ...args);
    } catch (e) {
      if (e instanceof AdminAuthError) {
        return Response.json({ error: e.message }, { status: e.status, headers: { "Cache-Control": "no-store" } });
      }
      throw e;
    }
  };
}
