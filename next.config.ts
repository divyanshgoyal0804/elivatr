import type { NextConfig } from "next";
import { REDIRECTS } from "./lib/redirects";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["@ffprobe-installer/ffprobe", "sharp"],
  trailingSlash: true, // original Elivatr paths all end in a slash
  async redirects() {
    return REDIRECTS;
  },
};

export default nextConfig;
