import type { NextConfig } from "next";
import { REDIRECTS } from "./lib/redirects";

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets verification builds live beside (not inside) .next, which a running `next dev` rewrites.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  // No raised server-action body limit: the career CV goes straight to storage (presigned PUT), so actions only carry small text fields
  // (Vercel caps request bodies at 4.5 MB regardless).
  serverExternalPackages: ["@ffprobe-installer/ffprobe", "sharp"],
  // The upload-verification route runs ffprobe and sharp. @ffprobe-installer/ffprobe finds its platform binary with a computed
  // require.resolve (`@ffprobe-installer/${platform}-${arch}/ffprobe`), which the file tracer cannot follow, and sharp's native
  // addon is likewise a computed require. List both explicitly (only the installed platform's packages exist, so on Vercel this
  // is linux-x64) and only for this route, so no other function carries the ~40 MB of binaries.
  outputFileTracingIncludes: {
    // The tracer does not follow the sitemap's runtime reads of content/ (metadata route); without these it fails on Vercel only.
    "/sitemap.xml": ["./content/site/**/*", "./content/source/sitemap-urls.json"],
    "/api/admin/media/[id]/complete": ["./node_modules/@ffprobe-installer/**/*", "./node_modules/@img/**/*", "./node_modules/sharp/**/*"],
  },
  trailingSlash: true, // original Elivatr paths all end in a slash
  async headers() {
    // Admin pages and APIs hold drafts: never cached, never indexed.
    return [{ source: "/admin/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  async redirects() {
    return REDIRECTS;
  },
};

export default nextConfig;
