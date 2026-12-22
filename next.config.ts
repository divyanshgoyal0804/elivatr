import type { NextConfig } from "next";
import { REDIRECTS } from "./lib/redirects";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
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
