import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const ORIGIN = "https://elivatr.com";
export const SNAPSHOT_DATE = "2026-12-22";
export const USER_AGENT = "Mozilla/5.0 (compatible; ElivatrMigrationBot/1.0)";
/** Minimum gap between our own HTTP requests / navigations (ms). */
export const POLITE_DELAY_MS = 1000;
export const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
} as const;
export type ViewportName = keyof typeof VIEWPORTS;

export const DIRS = {
  source: path.join(ROOT, "content/source"),
  snapshot: path.join(ROOT, "content/source", `snapshot-${SNAPSHOT_DATE}`),
  assetsOriginal: path.join(ROOT, "content/source/assets-original"),
  site: path.join(ROOT, "content/site"),
  importDir: path.join(ROOT, "content/import"),
  publicMedia: path.join(ROOT, "public/media/source"),
  browserScript: path.join(ROOT, "scripts/import/browser/extract.js"),
};

export const FILES = {
  manifest: path.join(DIRS.source, "manifest.json"),
  pages: path.join(DIRS.source, "pages.json"),
  clones: path.join(DIRS.source, "clones.json"),
  assets: path.join(DIRS.source, "assets.json"),
  contacts: path.join(DIRS.source, "contacts.json"),
  sitemaps: path.join(DIRS.source, "sitemap-urls.json"),
  orphans: path.join(DIRS.source, "orphans.json"),
  redirects: path.join(DIRS.source, "redirects.json"),
  report: path.join(DIRS.source, "REPORT.md"),
  posts: path.join(DIRS.importDir, "posts.json"),
};

/** URL patterns we never crawl (files, admin, feeds, APIs). */
export const CRAWL_EXCLUDE = [
  /\/wp-content\//,
  /\/wp-json\//,
  /\/wp-admin/,
  /\/wp-login/,
  /\/xmlrpc/,
  /\/feed\/?$/,
  /\/comments\/feed/,
  /[?&]replytocom=/,
  /[?&]s=/,
  /\.(jpe?g|png|gif|webp|avif|svg|pdf|zip|mp4|webm|mov|docx?|xlsx?|pptx?|ico|xml|css|js)(\?|$)/i,
];
