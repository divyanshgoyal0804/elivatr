import { readFileSync } from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";
import { getEnv } from "@/lib/env";
import { listPages } from "@/lib/content";
import { getPublishedIndex } from "@/lib/posts/public";

export const dynamic = "force-dynamic";

/** Pages the live sitemap listed AND that we render (includes /terms-of-service/: listed by the live sitemap though nothing links to it). */
function liveSitemapPaths(): Set<string> {
  const urls = JSON.parse(readFileSync(path.join(process.cwd(), "content/source/sitemap-urls.json"), "utf8")) as unknown;
  const out = new Set<string>();
  const walk = (n: unknown) => {
    if (typeof n === "string") {
      try { out.add(new URL(n).pathname); } catch { /* not a url */ }
    } else if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === "object") Object.values(n).forEach(walk);
  };
  walk(urls);
  return out;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getEnv().SITE_URL.replace(/\/$/, "");
  const live = liveSitemapPaths();
  const pagePaths = listPages().map((p) => p.path).filter((p) => live.has(p));
  const idx = await getPublishedIndex();
  const entries: MetadataRoute.Sitemap = [
    ...new Set(["/", ...pagePaths, "/blog/"]),
  ].map((p) => ({ url: `${base}${p}` }));
  for (const p of idx.posts) entries.push({ url: `${base}/${p.slug}/`, lastModified: p.lastModified });
  for (const c of idx.categories) entries.push({ url: `${base}/category/${c}/` });
  for (const t of idx.tags) entries.push({ url: `${base}/tag/${t}/` });
  for (const a of idx.authors) entries.push({ url: `${base}/author/${a}/` });
  return entries;
}
