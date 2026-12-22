import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { listPages } from "./index";

/** Shape shared by every content/site page file (sections → items, each text traced by `src`). */
export interface PageItem {
  role: string;
  surface?: string;
  text?: string;
  src: string;
  href?: string;
  path?: string | null;
  kind?: string;
  width?: number;
  height?: number;
  hiddenState?: string;
  textTransform?: string;
}
export interface PageSection {
  container: string;
  items: PageItem[];
}
interface SeoText {
  text: string;
  src: string;
}
export interface PageSeo {
  title?: SeoText | null;
  description?: SeoText | null;
  ogTitle?: SeoText | null;
  ogDescription?: SeoText | null;
  ogSiteName?: SeoText | null;
  ogType?: SeoText | null;
}
export interface PageFile {
  path: string;
  legacyPath?: string;
  orphan?: boolean;
  sections: PageSection[];
  seo: PageSeo;
  form?: unknown;
}

const SITE_DIR = path.join(process.cwd(), "content", "site");
const cache = new Map<string, PageFile>();

export function loadPage(file: string): PageFile {
  let p = cache.get(file);
  if (!p) {
    p = JSON.parse(readFileSync(path.join(SITE_DIR, file), "utf8")) as PageFile;
    cache.set(file, p);
  }
  return p;
}

export function loadPageByPath(pagePath: string): PageFile {
  const ref = listPages().find((p) => p.path === pagePath);
  if (!ref) throw new Error(`No content/site file for ${pagePath}`);
  return loadPage(ref.file);
}

/** Flatten a page's items (document order). */
export const itemsOf = (page: PageFile, opts: { visibleOnly?: boolean } = {}): PageItem[] =>
  page.sections.flatMap((s) => s.items).filter((i) => !(opts.visibleOnly && i.hiddenState === "css-hidden"));

export const sectionById = (page: PageFile, id: string) => page.sections.find((s) => s.container === id);

/** Image alt: source text verbatim ("" when the source has none). */
export const altOf = (i: PageItem) => i.text ?? "";

/** Metadata from the page's own source SEO (exact values; canonical from content/source seo capture). */
export function pageMetadata(pagePath: string): Metadata {
  const page = loadPageByPath(pagePath);
  const seoAll = (JSON.parse(readFileSync(path.join(SITE_DIR, "seo.json"), "utf8")) as { pages: Record<string, { canonical?: string }> }).pages;
  const canonical = seoAll[pagePath]?.canonical;
  const s = page.seo;
  const title = (s.ogTitle ?? s.title)?.text;
  const description = (s.description ?? s.ogDescription)?.text;
  return {
    ...(title ? { title: { absolute: title } } : {}),
    ...(description ? { description } : {}),
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: {
      ...(title ? { title } : {}),
      ...(s.ogDescription ? { description: s.ogDescription.text } : description ? { description } : {}),
      ...(s.ogSiteName ? { siteName: s.ogSiteName.text } : {}),
      type: "article",
      ...(canonical ? { url: canonical } : {}),
    },
  };
}

let manifestCache: Map<string, { selector?: string; media?: { src?: string } }> | null = null;
/** Media/embed URL recorded in the source manifest for a block id (e.g. the contact page map embed). */
export function manifestMediaSrc(id: string): string | null {
  if (!manifestCache) {
    const list = JSON.parse(readFileSync(path.join(process.cwd(), "content", "source", "manifest.json"), "utf8")) as { id: string; selector?: string; media?: { src?: string } }[];
    manifestCache = new Map(list.map((b) => [b.id, b]));
  }
  return manifestCache.get(id)?.media?.src ?? null;
}

/** DOM selector recorded for a manifest block (used to recover which slider an image belonged to). */
export function manifestSelector(id: string): string | null {
  manifestMediaSrc(id); // warms the cache
  return manifestCache?.get(id)?.selector ?? null;
}
