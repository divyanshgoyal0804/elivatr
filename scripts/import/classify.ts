import { FILES, ORIGIN } from "./config";
import type { SitemapEntry } from "./crawl";
import type { PageCaptures } from "./manifest";
import { canonicalUrl, pageSlug, politeFetch, readJson, sleep, writeJson, exists } from "./util";

export interface PageRecord {
  url: string;
  slug: string;
  status: number;
  finalUrl: string;
  title: string;
  sitemapType: string | null;
  reachableFromHome: boolean;
  linkedFrom: string[];
  classification: string;
  reason: string;
  blocks?: number;
  viewports: string[];
}
export interface OrphanRecord {
  url: string;
  sitemapType: string;
  status: number;
  title: string;
  loremIpsum: boolean;
  classification: string;
  reason: string;
  textSample: string;
}

/** Reachability from the home page over the rendered link graph (desktop + phone, hidden links included). */
export function reachableSet(pages: PageCaptures[], redirects: Record<string, string> = {}): { reachable: Set<string>; linkedFrom: Map<string, Set<string>> } {
  const graph = new Map<string, Set<string>>();
  const linkedFrom = new Map<string, Set<string>>();
  for (const p of pages) {
    const out = new Set<string>();
    for (const cap of [p.desktop, p.phone]) {
      if (!cap) continue;
      for (const l of cap.links) {
        const c0 = l.abs ? canonicalUrl(l.abs) : null;
        const c = c0 ? (redirects[c0] ?? c0) : null;
        if (c && c !== p.url) {
          // prev/next/index links between theme-demo portfolio items do not make demo content "public"
          if (/^\/portfolio-item\//.test(new URL(p.url).pathname) && /^\/(portfolio-item|standard-list)\//.test(new URL(c).pathname)) continue;
          out.add(c);
          if (!linkedFrom.has(c)) linkedFrom.set(c, new Set());
          linkedFrom.get(c)!.add(p.slug);
        }
      }
    }
    graph.set(p.url, out);
  }
  const start = `${ORIGIN}/`;
  const seen = new Set<string>([start]);
  const q = [start];
  while (q.length) {
    const u = q.shift()!;
    for (const n of graph.get(u) ?? []) if (!seen.has(n)) {
      seen.add(n);
      q.push(n);
    }
  }
  return { reachable: seen, linkedFrom };
}

function kindOf(url: string): string {
  const p = new URL(url).pathname;
  if (/^\/portfolio-item\//.test(p)) return "portfolio-item";
  if (/^\/sections\//.test(p)) return "theme-section-template";
  if (/^\/(category|tag|portfolio_category|author)\//.test(p) || /^\/\d{4}\/\d{2}\/$/.test(p)) return "archive";
  return "page";
}

export async function lightFetch(url: string): Promise<{ status: number; title: string; lorem: boolean; sample: string }> {
  try {
    const res = await politeFetch(url);
    const html = await res.text();
    const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
    const body = html.replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const lorem = /lorem ipsum|dolor sit amet/i.test(body);
    const main = /id="content"[\s\S]*$/i.exec(html)?.[0] ?? html;
    const mtxt = main.replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return { status: res.status, title, lorem, sample: mtxt.slice(0, 160) };
  } catch (e) {
    return { status: 0, title: "", lorem: false, sample: (e as Error).message };
  }
}

export async function classifyAll(entries: SitemapEntry[], pages: PageCaptures[]): Promise<{ pageRecords: PageRecord[]; orphans: OrphanRecord[] }> {
  const redirects: Record<string, string> = exists(FILES.redirects)
    ? Object.fromEntries(readJson<{ redirects: Array<{ from: string; to: string }> }>(FILES.redirects).redirects.map((r) => [r.from, canonicalUrl(r.to) ?? r.to]))
    : {};
  const { reachable, linkedFrom } = reachableSet(pages, redirects);
  const bySlug = new Map(pages.map((p) => [p.url, p]));
  const sm = new Map(entries.map((e) => [canonicalUrl(e.url) ?? e.url, e]));
  const pageRecords: PageRecord[] = [];
  for (const p of pages) {
    const cap = p.desktop ?? p.phone!;
    const e = sm.get(p.url);
    const isReach = reachable.has(p.url);
    let classification: string;
    let reason: string;
    if (cap.status !== 200) {
      classification = "unavailable";
      reason = `HTTP ${cap.status}`;
    } else if (isReach) {
      classification = kindOf(p.url) === "archive" ? "archive-reachable" : kindOf(p.url) === "portfolio-item" ? "portfolio-item-reachable" : "public-page";
      reason = `linked from rendered public site (${[...(linkedFrom.get(p.url) ?? [])].slice(0, 4).join(", ") || "home"})`;
    } else {
      classification = "orphan-not-linked";
      reason = `listed in ${e?.type ?? "?"} sitemap but no link on any rendered public page`;
    }
    pageRecords.push({
      url: p.url,
      slug: p.slug,
      status: cap.status,
      finalUrl: cap.finalUrl,
      title: cap.seo.title,
      sitemapType: e?.type ?? null,
      reachableFromHome: isReach,
      linkedFrom: [...(linkedFrom.get(p.url) ?? [])].sort(),
      classification,
      reason,
      viewports: [p.desktop ? "desktop" : "", p.phone ? "phone" : ""].filter(Boolean),
    });
  }
  // sitemap URLs that were not snapshotted get a light check (status, title, demo-content detection)
  const cached = exists(FILES.orphans) ? readJson<{ orphans: OrphanRecord[] }>(FILES.orphans).orphans : [];
  const cacheBy = new Map(cached.map((o) => [o.url, o]));
  const orphans: OrphanRecord[] = [];
  for (const e of entries) {
    const u = canonicalUrl(e.url) ?? e.url;
    if (bySlug.has(u)) continue;
    const hit = cacheBy.get(u);
    if (hit) {
      orphans.push(hit);
      continue;
    }
    const r = await lightFetch(u);
    const k = kindOf(u);
    let classification = "orphan-not-linked";
    let reason = `listed in ${e.type} sitemap; not linked from any rendered public page`;
    if (e.type === "cpt_sections") {
      classification = "theme-template";
      reason = "WordPress theme header/footer/popup template (cpt_sections); not a public page";
    } else if (k === "portfolio-item") {
      const demo = r.lorem || /^[a-z]/.test(r.title);
      classification = demo ? "theme-demo" : "orphan-portfolio-item";
      reason = r.lorem
        ? "portfolio-item with Lorem ipsum placeholder copy (theme demo content); not linked from public site"
        : demo
          ? "portfolio-item with theme-demo name/structure (lowercase demo title); not linked from public site"
          : "real-looking portfolio-item not linked from public site — owner to decide whether it is meant to be public";
    } else if (k === "archive") {
      classification = "orphan-archive";
      reason = `${e.type} archive not linked from any rendered public page`;
    }
    orphans.push({ url: u, sitemapType: e.type, status: r.status, title: r.title, loremIpsum: r.lorem, classification, reason, textSample: r.sample });
    await sleep(0);
  }
  writeJson(FILES.orphans, { generated: new Date().toISOString(), orphans });
  writeJson(FILES.pages, { generated: new Date().toISOString(), pages: pageRecords });
  return { pageRecords, orphans };
}
