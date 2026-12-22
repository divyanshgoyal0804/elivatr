/** Route map + header active-tab matching. Pure (no server-only) so client code can import it. */

export const SERVICE_PATHS = [
  "/brand-identity/",
  "/packaging-design/",
  "/social-media-marketing/",
  "/google-meta-ads/",
  "/website-development/",
  "/seo/",
] as const;

/** Root-level portfolio detail slugs (kept at original paths). Verified against content/site/work in tests. */
export const WORK_DETAIL_PATHS = [
  "/blum-ice-cream/",
  "/chandigarh-sweets-packging-design/",
  "/fineart-packaging-design/",
  "/nasha-nawab-whisky-packging-design/",
  "/saldah-ad-whisky-packaging/",
  "/saldah-whisky-packging-design/",
  "/whisky-packging-design/",
] as const;

export const ROUTES = {
  home: "/",
  servicesSection: "/#services",
  work: "/work/",
  about: "/about/",
  caseStudies: "/case-studies/",
  caseStudyIntraglobe: "/portfolio-item/about-intraglobe/",
  blog: "/blog/",
  contact: "/contact/",
  career: "/career/",
  privacy: "/privacy-policy/",
} as const;

export type TabKey = "work" | "services" | "about" | "case-studies" | "contact";

/** Header tab key by its live href (Services href is "#", handled separately). */
export function tabKeyForHref(href: string): TabKey | null {
  switch (href) {
    case ROUTES.work: return "work";
    case ROUTES.about: return "about";
    case ROUTES.caseStudies: return "case-studies";
    case ROUTES.contact: return "contact";
    default: return href === "#" || href === ROUTES.servicesSection ? "services" : null;
  }
}

export function normalizePath(pathname: string): string {
  const p = pathname.split(/[?#]/)[0] ?? "/";
  return p.endsWith("/") ? p : `${p}/`;
}

/** Which header tab is active for a pathname. Blog posts / unrelated routes → null. */
export function activeTabFor(pathname: string): TabKey | null {
  const p = normalizePath(pathname);
  if (p === ROUTES.work || (WORK_DETAIL_PATHS as readonly string[]).includes(p)) return "work";
  if ((SERVICE_PATHS as readonly string[]).includes(p)) return "services";
  if (p === ROUTES.about) return "about";
  if (p === ROUTES.caseStudies || p.startsWith("/portfolio-item/")) return "case-studies";
  if (p === ROUTES.contact) return "contact";
  return null;
}
