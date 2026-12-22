import type { NextConfig } from "next";
import { REDIRECTS } from "./lib/redirects";

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets verification builds live beside (not inside) .next, which a running `next dev` rewrites.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" } }, // career form resume (≤5 MB) + multipart overhead
  serverExternalPackages: ["@ffprobe-installer/ffprobe", "sharp"],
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
