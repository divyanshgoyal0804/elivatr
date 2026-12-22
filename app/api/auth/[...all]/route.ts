import { getAuth } from "@/lib/auth/auth";

export const dynamic = "force-dynamic";

// next.config has trailingSlash: true, so Next hands us "/api/auth/sign-in/email/".
// Better Auth routes have no trailing slash — normalise before delegating.
const handle = (req: Request) => {
  const url = new URL(req.url);
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, -1);
    return getAuth().handler(new Request(url, req));
  }
  return getAuth().handler(req);
};
export { handle as GET, handle as POST };
