/**
 * Permanent, one-hop redirects consumed by next.config.ts.
 * Only paths that actually change are listed.
 * - /portfolio-item/project1/ : source 301s to about-intraglobe (REPORT §8.14); we keep that.
 * - WordPress date archives (/2026/12/, /2026/12/12/ …) are not rebuilt; they go to the blog index.
 * Targets never appear as a `source` (checked in tests), so every chain is a single hop.
 */
export interface RedirectRule {
  source: string;
  destination: string;
  permanent: true;
}

export const REDIRECTS: RedirectRule[] = [
  { source: "/portfolio-item/project1/", destination: "/portfolio-item/about-intraglobe/", permanent: true },
  { source: "/:year(\\d{4})/:month(\\d{2})/", destination: "/blog/", permanent: true },
  { source: "/:year(\\d{4})/:month(\\d{2})/:day(\\d{2})/", destination: "/blog/", permanent: true },
];
