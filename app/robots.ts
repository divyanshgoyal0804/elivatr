import type { MetadataRoute } from "next";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/preview"] }],
    sitemap: `${getEnv().SITE_URL.replace(/\/$/, "")}/sitemap.xml`,
  };
}
