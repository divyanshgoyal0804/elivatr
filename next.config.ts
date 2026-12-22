import type { NextConfig } from "next";
import { REDIRECTS } from "./lib/redirects";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" } }, // career form resume (≤5 MB) + multipart overhead
  trailingSlash: true, // original Elivatr paths all end in a slash
  async redirects() {
    return REDIRECTS;
  },
};

export default nextConfig;
