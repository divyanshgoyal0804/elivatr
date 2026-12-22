import "server-only";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Typed, server-only loaders for content/site/*.json.
 * Every text is `{ text, src }`; `src` is the manifest id (kept for verification).
 * Use `t(x)` to get the string.
 */
const Text = z.object({ text: z.string(), src: z.string() });
const NavLink = z.object({ label: Text, href: z.string(), hrefSrc: z.string() });

const NavigationSchema = z.object({
  logo: z.object({
    path: z.string(),
    width: z.number(),
    height: z.number(),
    href: z.string(),
  }),
  items: z.array(NavLink.extend({ hasDropdown: z.boolean() })),
  services: z.array(NavLink),
  cta: NavLink,
  mobileMenu: z.object({
    items: z.array(NavLink),
    services: z.array(NavLink),
    taglines: z.array(Text),
  }),
  whatsappWidget: z.object({ label: Text }),
});

const FooterSchema = z.object({
  heading: Text,
  cta: NavLink,
  contact: z.object({
    phone: z.object({ label: Text, value: Text }),
    email: z.object({ label: Text, value: Text }),
    address: z.object({ label: Text, value: Text }),
  }),
  links: z.array(NavLink),
  social: z.array(z.object({ href: z.string(), hrefSrc: z.string(), platform: z.string() })),
  legal: Text,
  wordmark: z.object({ path: z.string(), width: z.number(), height: z.number() }),
});

export type Navigation = z.infer<typeof NavigationSchema>;
export type Footer = z.infer<typeof FooterSchema>;
export type TextNode = z.infer<typeof Text>;

const BlogLabelsSchema = z.object({ readMore: Text, heading: Text });
export type BlogLabels = z.infer<typeof BlogLabelsSchema>;

const SITE_DIR = path.join(process.cwd(), "content", "site");

function readJson(rel: string): unknown {
  return JSON.parse(readFileSync(path.join(SITE_DIR, rel), "utf8"));
}

/** The string of a `{text, src}` node. */
export function t(node: { text: string }): string {
  return node.text;
}

export function getNavigation(): Navigation {
  return NavigationSchema.parse(readJson("navigation.json"));
}

/** Page meta from content/site/seo.json keyed by path (prefers the clean og title). */
export function getPageSeo(pagePath: string): { title: string; description: string | null } | null {
  const pages = (readJson("seo.json") as { pages: Record<string, { title?: { text: string } | null; ogTitle?: { text: string } | null; description?: { text: string } | null; ogDescription?: { text: string } | null }> }).pages;
  const e = pages[pagePath];
  if (!e) return null;
  const title = e.ogTitle?.text ?? e.title?.text;
  if (!title) return null;
  return { title, description: e.description?.text ?? e.ogDescription?.text ?? null };
}

/** Blog archive labels (traced to the live /blog/ page). */
export function getBlogLabels(): BlogLabels {
  return BlogLabelsSchema.parse(readJson("blog-labels.json"));
}

export function getFooter(): Footer {
  return FooterSchema.parse(readJson("footer.json"));
}

/** Contact details from the live off-canvas line "+91 9310766684 hello@elivatr.com". */
export function getOffcanvasContact(nav: Navigation): { phone: string; email: string } | null {
  const line = nav.mobileMenu.taglines.find((x) => x.text.includes("@"));
  if (!line) return null;
  const parts = line.text.trim().split(/\s+/);
  const email = parts.pop() ?? "";
  return { phone: parts.join(" "), email };
}

export function getOffcanvasTagline(nav: Navigation): string | null {
  return nav.mobileMenu.taglines.find((x) => !x.text.includes("@"))?.text ?? null;
}

/** href derived from the visible text on the same surface (never the live placeholders). */
export const telHref = (visible: string) => `tel:${visible.replace(/[^\d+]/g, "")}`;
export const mailHref = (visible: string) => `mailto:${visible.trim()}`;

export interface PageRef {
  file: string;
  path: string;
}

/** Every content/site page file with its public path (used by route stubs). */
export function listPages(): PageRef[] {
  const out: PageRef[] = [];
  const scan = (dir: string) => {
    for (const e of readdirSync(path.join(SITE_DIR, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, e.name);
      if (e.isDirectory()) scan(rel);
      else if (e.name.endsWith(".json")) {
        const j = readJson(rel) as { path?: unknown };
        if (typeof j.path === "string") out.push({ file: rel, path: j.path });
      }
    }
  };
  scan("");
  return out;
}

/** First heading text of a page file, or null. */
export function getFirstHeading(file: string): string | null {
  if (!existsSync(path.join(SITE_DIR, file))) return null;
  let found: string | null = null;
  const walk = (o: unknown) => {
    if (found !== null) return;
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      if (r.role === "heading" && typeof r.text === "string") {
        found = r.text;
        return;
      }
      Object.values(r).forEach(walk);
    }
  };
  walk(readJson(file));
  return found;
}
