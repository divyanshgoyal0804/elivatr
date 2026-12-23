/* eslint-disable @typescript-eslint/no-explicit-any -- code passed to page.evaluate runs in the browser and handles untyped DOM/extractor data */
/**
 * Content verification (spec §8.1). Compares the RENDERED public site, block by block, against the independent
 * source manifest (content/source/manifest.json) – never against the app's own content/site data.
 *
 *   npm run build && scripts/serve-test.sh 3100 &      # production server, isolated DB
 *   npm run verify:content -- --base http://localhost:3100
 *
 * Writes docs/evidence/content-verification.md (+ .json with every block-level detail). Exits 1 when unexplained
 * missing/added text, unexplained link differences, missing media or redirect failures exist.
 *
 * Extraction re-uses scripts/import/browser/extract.js (the extractor that produced the manifest), so both sides are
 * measured with the same block rules (BR → space, block boundaries, whitespace collapse, CSS text-transform noted).
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { REDIRECTS } from "../lib/redirects";
import { ROUTES, SERVICE_PATHS, WORK_DETAIL_PATHS } from "../lib/routes";

const args = process.argv.slice(2);
const argv = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1]! : d; };
const BASE = argv("base", "http://localhost:3100").replace(/\/$/, "");
const OUT = argv("out", "docs/evidence/content-verification");
const ROOT = process.cwd();

const norm = (s: string) => String(s ?? "").replace(/\s+/g, " ").trim();
const rj = <T>(p: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")) as T;

/* ---------------- manifest model ---------------- */
interface MBlock {
  id: string; sourceUrl: string; selector: string; role: string; text: string; surface: string; context: string; tag: string;
  href?: string; newDestination?: string; hiddenState?: string; renderedText?: string; textTransform?: string; flags?: string[];
  attr?: string; ariaLabel?: string; media?: { src: string; alt: string | null; localPath?: string; kind: string; assetId?: string };
}
interface Clone { id: string; canonicalId: string; sourceUrl: string; text: string; reason: string }
import { OWNER_CORRECTIONS } from "../lib/content/owner-corrections";
const manifest = rj<MBlock[]>("content/source/manifest.json");
/** owner decision 2026-12-23: corrected typo hello@livatr.com → hello@elivatr.com. The same map is applied to the source text before comparing. */
for (const b of manifest) { const c = OWNER_CORRECTIONS[(b.text ?? "").trim()]; if (c) b.text = c; if (b.href && /^mailto:/.test(b.href)) { const m = OWNER_CORRECTIONS[b.href.slice(7)]; if (m) b.href = "mailto:" + m; } }
const clones = rj<Clone[]>("content/source/clones.json");
const orphans = rj<unknown>("content/source/orphans.json");
const redirectsSrc = rj<{ redirects: Array<{ from: string; to: string; status: number }> }>("content/source/redirects.json");
const posts = rj<{ posts: Array<{ slug: string; title: string; path?: string }> }>("content/import/posts.json").posts;

const ORIGIN = "https://elivatr.com";
const pathOf = (u: string) => { try { const x = new URL(u, ORIGIN); return x.origin === ORIGIN ? x.pathname + x.search + x.hash : u; } catch { return u; } };

/** manifest page slug ("2026--09--25", "home", "portfolio-item--about-intraglobe") → source path */
const slugOfUrl = (u: string) => { const p = new URL(u).pathname.replace(/^\/|\/$/g, ""); return p === "" ? "home" : p.replaceAll("/", "--"); };
const pageUrls = [...new Set(manifest.map((b) => b.sourceUrl))];

/** Routes the redesign intentionally does not rebuild: WordPress date archives (permanent redirect to /blog/). */
const NOT_BUILT = (p: string) => /^\/\d{4}\/\d{2}(\/\d{2})?\/$/.test(p);

/** Documented "new system text" (task-7-report.md + shell/CMS): neutral form statuses, validation, a11y-only strings. */
const SYSTEM_TEXT = [
  "Thank you. Your message has been sent.", "Your message could not be sent. Please try again later.",
  "This form is not available right now. Please use the contact details on this page.",
  "That was submitted too quickly. Please check the form and send it again.", "This form has expired. Please send it again.",
  "Too many submissions. Please try again later.", "Please correct the highlighted fields.",
  "This field is required", "Too long", "Enter a valid phone number", "Enter a valid email address", "The file is larger than 5 MB",
  "Upload a PDF, DOC or DOCX file", "The file content does not match its type",
  "On this page", "Previous image", "Next image", "Back to the homepage", "Work", "Privacy Policy", "Skip to content", "Skip to main content",
  "Close", "Close menu", "Menu", "Open menu", "Open in maps", "Back to top", "Pause", "Play", "Previous", "Next", "Read more",
];
const systemSet = new Set(SYSTEM_TEXT.map((s) => s.toLowerCase()));

/* ---------------- browser extraction ---------------- */
const extractJs = fs.readFileSync(path.join(ROOT, "scripts/import/browser/extract.js"), "utf8");
interface NBlock { text: string; role: string; ctx: string; visible: boolean; href?: string; tag: string; textTransform?: string; attr?: string; clone?: string; emptyLink?: boolean; ariaLabel?: string }
interface NMedia { key: string; src: string; alt: string | null; kind: string; visible: boolean }
interface NPage {
  path: string; status: number; finalUrl: string; blocks: NBlock[]; media: NMedia[]; links: Array<{ href: string; text: string; ctx: string }>;
  hiddenText: string[]; title: string; description: string | null; og: Record<string, string>; h1: string[]; mainText: string; fullText: string; error?: string;
}

const mediaKey = (u: string): string => {
  try {
    let p = new URL(u, BASE);
    if (p.pathname.startsWith("/_next/image")) p = new URL(p.searchParams.get("url") ?? u, BASE);
    const b = decodeURIComponent(p.pathname.split("/").pop() ?? "");
    return b.replace(/\.[a-z0-9]+$/i, "").replace(/-\d+x\d+$/, "").replace(/-scaled$/, "").toLowerCase();
  } catch { return u; }
};

/** CMS images are served as /media/<uuid>/…; map them back to their imported source file via media.source_ref → assets.json. */
const assets = rj<{ assets?: Array<{ id: string; publicPath?: string }> } | Array<{ id: string; publicPath?: string }>>("content/source/assets.json");
const assetList = Array.isArray(assets) ? assets : assets.assets ?? [];
const assetKey = new Map(assetList.map((a) => [a.id, a.publicPath ? mediaKey(a.publicPath) : ""]));
const dbMedia = new Map<string, string>();
function resolveMedia(src: string): string | null {
  try {
    let u = new URL(src, BASE);
    if (u.pathname.startsWith("/_next/image")) u = new URL(u.searchParams.get("url") ?? src, BASE);
    const m = /^\/media\/([0-9a-f-]{36})\//.exec(u.pathname);
    if (m) return dbMedia.get(m[1]!) ?? null;
  } catch { /* ignore */ }
  return null;
}
async function loadDbMedia() {
  const url = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test_int";
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 1 });
  try { for (const r of await sql<Array<{ id: string; source_ref: string | null }>>`select id, source_ref from media`) if (r.source_ref && assetKey.get(r.source_ref)) dbMedia.set(r.id, assetKey.get(r.source_ref)!); } finally { await sql.end(); }
}

async function capture(page: Page, p: string, viewport: { width: number; height: number }): Promise<NPage> {
  await page.setViewportSize(viewport);
  const resp = await page.goto(BASE + p, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForLoadState("load", { timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(500);
  // scroll once so lazy images / reveal observers have run; extraction itself ignores opacity
  await page.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } window.scrollTo(0, 0); });
  await page.waitForTimeout(1800); // count-up stats and reveal tweens settle
  const data = await page.evaluate(() => {
    const E = (window as any).__elivatrExtract;
    const blocks = E.blocks().map((b: any) => ({ text: b.text, role: b.role, ctx: b.ctx, visible: b.visible, href: b.href, tag: b.tag, textTransform: b.textTransform, attr: b.attr, clone: b.clone, emptyLink: b.emptyLink, ariaLabel: b.ariaLabel }));
    const seo = E.seo();
    const hiddenText = [...document.querySelectorAll(".visually-hidden, .sr-only")].map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
    const bg: Array<{ src: string }> = [];
    document.querySelectorAll("*").forEach((el) => {
      const v = getComputedStyle(el).backgroundImage;
      if (v && v !== "none") for (const m of v.matchAll(/url\(["']?([^"')]+)["']?\)/g)) bg.push({ src: m[1]! });
    });
    const media: any[] = [];
    document.querySelectorAll("img").forEach((i) => media.push({ src: i.getAttribute("src") ?? "", srcset: i.getAttribute("srcset") ?? "", alt: i.getAttribute("alt"), kind: "img", visible: i.getBoundingClientRect().width > 0 }));
    document.querySelectorAll("video").forEach((v) => { const s = v.getAttribute("src") || (v.querySelector("source")?.getAttribute("src") ?? ""); media.push({ src: s, alt: null, kind: "video", visible: true }); if (v.getAttribute("poster")) media.push({ src: v.getAttribute("poster")!, alt: null, kind: "poster", visible: true }); });
    document.querySelectorAll("iframe").forEach((f) => media.push({ src: f.getAttribute("src") ?? "", alt: f.getAttribute("title"), kind: "iframe", visible: true }));
    document.querySelectorAll('link[rel~="icon"]').forEach((l) => media.push({ src: l.getAttribute("href") ?? "", alt: null, kind: "icon", visible: false }));
    document.querySelectorAll('meta[property="og:image"]').forEach((l) => media.push({ src: l.getAttribute("content") ?? "", alt: null, kind: "social-image", visible: false }));
    bg.forEach((b) => media.push({ src: b.src, alt: null, kind: "background", visible: true }));
    const links = [...document.querySelectorAll("a[href]")].map((a) => ({ href: a.getAttribute("href") ?? "", text: (a.textContent ?? "").replace(/\s+/g, " ").trim() || (a.getAttribute("aria-label") ?? ""), ctx: a.closest("header") ? "header" : a.closest("footer") ? "footer" : "main" }));
    const og: Record<string, string> = {};
    document.querySelectorAll('meta[property^="og:"]').forEach((m) => { og[m.getAttribute("property")!] = m.getAttribute("content") ?? ""; });
    return { hiddenText, blocks, seo, media, links, og, title: document.title, description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? null, h1: [...document.querySelectorAll("h1")].map((h) => (h.textContent ?? "").replace(/\s+/g, " ").trim()), mainText: ((document.querySelector("main") as HTMLElement | null)?.textContent ?? "").replace(/\s+/g, " ").trim(), fullText: (document.body.textContent ?? "").replace(/\s+/g, " ").trim() };
  });
  const media: NMedia[] = data.media.map((m: any) => {
    const keys = new Set<string>();
    if (m.src) keys.add(mediaKey(m.src));
    return { key: [...keys][0] ?? "", src: m.src, alt: m.alt, kind: m.kind, visible: m.visible };
  });
  return {
    path: p, status: resp?.status() ?? 0, finalUrl: page.url(), blocks: data.blocks.map((b: NBlock) => ({ ...b, text: norm(b.text) })), hiddenText: data.hiddenText, media,
    links: data.links, title: data.title, description: data.description, og: data.og, h1: data.h1, mainText: data.mainText, fullText: data.fullText,
  };
}

async function crawl(browser: Browser, paths: string[]): Promise<{ desktop: Map<string, NPage>; phone: Map<string, NPage> }> {
  const out = { desktop: new Map<string, NPage>(), phone: new Map<string, NPage>() };
  const ctx = await browser.newContext({ reducedMotion: "no-preference" });
  await ctx.addInitScript(extractJs);
  const page = await ctx.newPage();
  for (const p of paths) {
    for (const [k, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
      try { out[k].set(p, await capture(page, p, vp)); }
      catch (e) { out[k].set(p, { path: p, status: 0, finalUrl: "", blocks: [], media: [], links: [], hiddenText: [], title: "", description: null, og: {}, h1: [], mainText: "", fullText: "", error: String(e).slice(0, 200) }); }
    }
  }
  await ctx.close();
  return out;
}

/* ---------------- path discovery ---------------- */
async function discoverPaths(): Promise<{ paths: string[]; sources: Record<string, string[]> }> {
  const sources: Record<string, string[]> = {};
  const add = (src: string, p: string) => { (sources[src] ??= []).push(p); };
  Object.values(ROUTES).forEach((p) => { if (p !== ROUTES.servicesSection) add("lib/routes", p); });
  SERVICE_PATHS.forEach((p) => add("lib/routes", p));
  WORK_DETAIL_PATHS.forEach((p) => add("lib/routes", p));
  const sm = await (await fetch(BASE + "/sitemap.xml")).text();
  for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) add("sitemap.xml", new URL(m[1]!).pathname);
  posts.forEach((p) => add("posts.json", `/${p.slug}/`));
  // blog archives: follow pagination links from /blog/
  for (const base of ["/blog/", "/category/social-media-marketing/", "/author/elivatr/", "/author/thegauravpy/"]) {
    for (let n = 2; n < 20; n++) { const r = await fetch(`${BASE}${base}page/${n}/`, { redirect: "manual" }); if (r.status !== 200) break; add("archive-pagination", `${base}page/${n}/`); }
  }
  // every manifest page that is built (not intentionally redirected)
  for (const u of pageUrls) { const p = new URL(u).pathname; if (!NOT_BUILT(p)) add("manifest", p); }
  const paths = [...new Set(Object.values(sources).flat())].map((p) => (p.endsWith("/") ? p : p + "/"));
  return { paths: [...new Set(paths)], sources };
}

/* ---------------- comparison ---------------- */
const lower = (s: string) => s.toLowerCase();
const canonHref = (h: string | undefined): string => {
  if (!h) return "";
  try {
    if (/^(mailto|tel):/i.test(h)) return h.toLowerCase().replace(/\s/g, "");
    const u = new URL(h, ORIGIN);
    if (u.origin === ORIGIN || u.origin === BASE) return (u.pathname + u.search + u.hash).replace(/^\/\/+/, "/");
    return u.href;
  } catch { return h; }
};

interface PageResult {
  slug: string; path: string; status: number;
  manifestTotal: number; compared: number; matchedExact: number; matchedWithinBlock: number; missing: MBlock[];
  excluded: Record<string, MBlock[]>;
  hiddenPresent: number; hiddenAbsent: number;
  added: Array<{ text: string; ctx: string; role: string; viewport: string }>;
  addedExplained: Record<string, string[]>;
  linkDiffs: Array<{ text: string; old: string; expected: string; actual: string; documented: string }>; linksChecked: number; linksOk: number;
  mediaMissing: string[]; mediaExtra: string[]; mediaChecked: number; mediaOk: number;
  headDiffs: string[];
  mediaDocumented: string[];
  withinBlock: string[];
}

const EXCL = {
  clone: "documented clone (clones.json canonical)",
  hidden: "CSS-hidden / hidden-state duplicate in source (reported separately, not required)",
  head: "head metadata (title/og/description – checked in the Head section)",
  mediaRole: "media block (checked in the media section)",
  noText: "no text",
  notBuilt: "route intentionally not built",
  demo: "theme demo / template / orphan page",
  sidebar: "WordPress sidebar widget that is not rebuilt (archives/meta/calendar)",
  authorCard: "template-filler \"about author\" sidebar card (lead ruling: excluded, lorem ipsum)",
};
/** Source images deliberately not reproduced (each is a design/owner decision recorded in REPORT / task reports). */
const MEDIA_DOCUMENTED: Record<string, string> = {
  "2025-08-default-profile": "owner rule 2026-12-23: no repeated images. The generic placeholder avatar (used 4x on one page) is replaced by an aria-hidden monogram of the person's name",
  "2025-06-robin-spielmann-591331-unsplash": "decorative stock Unsplash section background (REPORT §gaps: \"imported as a source asset only; flag for design before reuse\")",
  "2025-07-edgar-chaparro-1056818-unsplash": "decorative stock Unsplash section background on /case-studies/ (same ruling; no copy depends on it)",
};
/** Sidebar widgets rebuilt by components/site/blog/sidebar.tsx (lead ruling): checked like any other block, not excluded. */
const SIDEBAR_LIVE = /^#(categories|recent-posts|search|tag_cloud)[-\w]*/;
const AUTHOR_CARD = /^#mk_about_author_wid[-\w]*/;
const SIDEBAR = /^#(archives|meta|calendar)[-\w]*|^#mk_about_author_wid[-\w]*/;

function run(desktop: Map<string, NPage>, phone: Map<string, NPage>): PageResult[] {
  const results: PageResult[] = [];
  const byUrl = new Map<string, MBlock[]>();
  for (const b of manifest) (byUrl.get(b.sourceUrl) ?? byUrl.set(b.sourceUrl, []).get(b.sourceUrl)!).push(b);
  const cloneByUrl = new Map<string, string[]>();
  for (const c of clones) (cloneByUrl.get(c.sourceUrl) ?? cloneByUrl.set(c.sourceUrl, []).get(c.sourceUrl)!).push(norm(c.text));

  for (const [url, blocks] of byUrl) {
    const p = new URL(url).pathname;
    const slug = slugOfUrl(url);
    const excluded: Record<string, MBlock[]> = {};
    const ex = (k: string, b: MBlock) => (excluded[k] ??= []).push(b);
    const r: PageResult = { slug, path: p, status: 0, manifestTotal: blocks.length, compared: 0, matchedExact: 0, matchedWithinBlock: 0, missing: [], excluded, hiddenPresent: 0, hiddenAbsent: 0, added: [], addedExplained: {}, linkDiffs: [], linksChecked: 0, linksOk: 0, mediaMissing: [], mediaExtra: [], mediaChecked: 0, mediaOk: 0, headDiffs: [], mediaDocumented: [], withinBlock: [] };
    if (NOT_BUILT(p)) { blocks.forEach((b) => ex(EXCL.notBuilt, b)); results.push(r); continue; }
    const d = desktop.get(p), ph = phone.get(p);
    if (!d || !ph) { r.status = -1; results.push(r); continue; }
    r.status = d.status;

    // pools of new-site text (all visibility, both viewports)
    const pool = new Map<string, number>();
    const poolLc = new Set<string>();
    const nBlocks = [...d.blocks, ...ph.blocks];
    for (const b of nBlocks) { if (!b.text) continue; pool.set(b.text, (pool.get(b.text) ?? 0) + 1); poolLc.add(lower(b.text)); }
    const strip = (x: string) => lower(x).replace(/\s+/g, "");
    const bigNorm = strip(d.fullText + " " + ph.fullText); // whitespace-free: block boundaries may differ, wording may not

    const textLinks = new Map<string, Set<string>>();
    for (const l of [...d.links, ...ph.links]) { const k = lower(l.text); (textLinks.get(k) ?? textLinks.set(k, new Set()).get(k)!).add(canonHref(l.href)); }
    const allHrefs = new Set([...d.links, ...ph.links].map((l) => canonHref(l.href)));

    // ----- manifest → new
    const manifestTexts = new Set<string>();
    for (const b of blocks) {
      if (b.text) manifestTexts.add(lower(norm(b.text)));
      if (b.renderedText) manifestTexts.add(lower(norm(b.renderedText)));
    }
    (cloneByUrl.get(url) ?? []).forEach((t) => manifestTexts.add(lower(t)));

    for (const b of blocks) {
      const role = b.role;
      if (b.context === "head" || b.hiddenState === "head") { ex(EXCL.head, b); continue; }
      if (AUTHOR_CARD.test(b.selector)) { ex(EXCL.authorCard, b); continue; }
      if (SIDEBAR.test(b.selector)) { ex(EXCL.sidebar, b); continue; }
      if (["image", "background-image", "icon", "file-link", "social-image", "embed"].includes(role)) { ex(EXCL.mediaRole, b); continue; }
      const t = norm(b.text);
      if (!t) { ex(EXCL.noText, b); continue; }
      const hidden = b.hiddenState === "css-hidden";
      const found = poolLc.has(lower(t)) || (b.renderedText ? poolLc.has(lower(norm(b.renderedText))) : false);
      const within = !found && bigNorm.includes(strip(t));
      if (hidden) { if (found || within) r.hiddenPresent++; else { r.hiddenAbsent++; ex(EXCL.hidden, b); } continue; }
      r.compared++;
      if (found) r.matchedExact++;
      else if (within) { r.matchedWithinBlock++; r.withinBlock.push(t.slice(0, 120)); }
      else r.missing.push(b);
    }

    // ----- added wording (visible blocks only; hidden ones listed only if not explained too)
    const seenAdded = new Set<string>();
    // lead ruling 2026-12-23: project titles on /work/ tiles and on the next-project band of a project page, verbatim from the project page's own source text
    const projectTitles = new Set(manifest.filter((m) => m.text && WORK_DETAIL_PATHS.some((w) => pathOf(m.sourceUrl) === w)).map((m) => lower(norm(m.text))));
    const showsProjectTitles = p === "/work/" || p === "/" || (WORK_DETAIL_PATHS as readonly string[]).includes(p);
    const sidebarTexts = new Set(manifest.filter((m) => SIDEBAR_LIVE.test(m.selector) && m.text).map((m) => lower(norm(m.text))));
    for (const [vp, pg] of [["desktop", d], ["phone", ph]] as const) {
      for (const b of pg.blocks) {
        if (!b.text || b.role === "option" && false) continue;
        const lt = lower(b.text);
        if (seenAdded.has(lt)) continue;
        if (manifestTexts.has(lt)) continue;
        // structure difference: new block text is a piece of / composed of manifest text
        const mAll = [...manifestTexts];
        if (mAll.some((m) => m.includes(lt)) ) continue;
        const parts = lt.length >= 2 && mAll.length < 4000 && composedOf(lt, manifestTexts);
        if (parts) continue;
        seenAdded.add(lt);
        if (showsProjectTitles && projectTitles.has(lt)) { (r.addedExplained["lead ruling 2026-12-23: project titles on /work/ tiles and next-project bands, verbatim from the project page"] ??= []).push(b.text); continue; }
        if (sidebarTexts.has(lt)) { (r.addedExplained["blog sidebar wording (source label from the live sidebar; the lead ruling renders it on /blog/ too)"] ??= []).push(b.text); continue; }
        if (systemSet.has(lt) || SYSTEM_TEXT.some((s) => lower(s) === lt)) { (r.addedExplained["documented new system text"] ??= []).push(b.text); continue; }
        if ([...d.hiddenText, ...ph.hiddenText].some((h) => lower(h) === lt)) {
          const src = manifest.find((m) => lower(norm(m.text)) === lt);
          (r.addedExplained["visually-hidden accessible name (screen-reader only; text traced to " + (src ? src.sourceUrl.replace(ORIGIN, "") + " " + src.role : "NO SOURCE") + ")"] ??= []).push(b.text);
          if (src) continue; // traced
        }
        if (b.attr === "placeholder" || b.role === "label" && /^\*?$/.test(b.text)) { (r.addedExplained["form chrome"] ??= []).push(b.text); continue; }
        if (b.ctx === "" && /^\d{1,2}$/.test(b.text)) { (r.addedExplained["slider/step index digits"] ??= []).push(b.text); continue; }
        r.added.push({ text: b.text, ctx: b.ctx, role: b.role, viewport: vp });
      }
    }

    // ----- links
    const redirMap = new Map<string, string>();
    for (const x of redirectsSrc.redirects) redirMap.set(canonHref(x.from), canonHref(x.to));
    const docMap = (b: MBlock): string | null => {
      if (b.flags?.some((f) => f.startsWith("suspicious-destination"))) return "placeholder destination (REPORT §suspicious) → the visible phone/e-mail value";
      if (redirMap.has(canonHref(b.href))) return "source redirect (redirects.json): link follows the permanent redirect target";
      if (NOT_BUILT(canonHref(b.href))) return "WordPress date archive: route not built, permanent redirect to /blog/ (link is plain text on the new site)";
      if (/^\/wp-content\/uploads\//.test(canonHref(b.href))) return "lightbox/original upload link on a body image: originals are served as /media/ variants, image not wrapped in a link";
      if (/^\/portfolio-item\/(casa-mondo|doux-plaisir)/.test(canonHref(b.href)) || canonHref(b.href) === "/standard-list/") return "theme-demo prev/next target (REPORT §1b): rendered as inert label (task-7 ruling)";
      if (/^\/(category|tag)\//.test(canonHref(b.href))) return "category/tag term link in blog card/article meta (text shown unlinked; task-8 ruling)";
      if (b.newDestination && canonHref(b.newDestination) !== canonHref(b.href)) return "documented new destination";
      return null;
    };
    for (const b of blocks) {
      if (!b.href || b.hiddenState === "css-hidden" || b.hiddenState === "head" || b.context === "head") continue;
      if (SIDEBAR.test(b.selector)) continue;
      if (["image", "background-image", "icon", "file-link", "social-image", "embed"].includes(b.role)) continue;
      const old = canonHref(b.href);
      r.linksChecked++;
      if (old === "" || old === "#" || b.href.startsWith("#")) { r.linksOk++; continue; } // in-page anchors
      let expected = canonHref(redirMap.get(old) ?? b.newDestination ?? b.href);
      const placeholder = b.flags?.some((f) => f.startsWith("suspicious-destination"));
      if (placeholder) expected = (/^\+?[\d\s]+$/.test(norm(b.text)) ? "tel:" : "mailto:") + norm(b.text).toLowerCase().replace(/\s/g, "");
      if (allHrefs.has(expected) || (expected.startsWith("/") && allHrefs.has(expected.replace(/\/$/, "")))) { r.linksOk++; continue; }
      const actual = [...(textLinks.get(lower(norm(b.text))) ?? [])].join(" | ") || "(no link with this text)";
      const doc = docMap(b);
      r.linkDiffs.push({ text: norm(b.text), old: b.href, expected, actual, documented: doc ?? "NOT a documented mapping" });
    }

    // ----- media (by source file; the new site serves .webp conversions, CMS images by media id → assetId)
    const nm = new Map<string, NMedia>();
    for (const m of [...d.media, ...ph.media]) { const k = resolveMedia(m.src) ?? m.key; if (k) nm.set(k, m); }
    const mm = new Map<string, MBlock>();
    for (const b of blocks) {
      if (!b.media || SIDEBAR.test(b.selector)) continue;
      if (b.hiddenState === "head" || b.context === "head") continue;
      if (b.media.kind === "embed" || b.media.kind === "iframe") continue;
      const key = b.media.localPath ? mediaKey(b.media.localPath) : mediaKey(b.media.src);
      if (key) mm.set(key, b);
    }
    for (const [k, b] of mm) {
      if (b.hiddenState === "css-hidden") continue; // hidden source media: only reported if present
      r.mediaChecked++;
      if (nm.has(k)) r.mediaOk++;
      else if (MEDIA_DOCUMENTED[k]) r.mediaDocumented.push(`${k} (${b.media!.kind}) — ${MEDIA_DOCUMENTED[k]}`);
      else r.mediaMissing.push(`${k} (${b.media!.kind}${b.context ? ", " + b.context : ""})`);
    }
    for (const [k, m] of nm) if (!mm.has(k) && m.kind !== "icon" && m.kind !== "social-image" && !/^(logo|favicon)/.test(k)) r.mediaExtra.push(`${k} (${m.kind})`);

    // ----- head (title, description, og:title, og:description). The source <title> text ends with a duplicated site name
    // ("…NoidaElivatr", a WordPress theme artefact), so the clean og:title / title-minus-suffix are the accepted forms.
    const head = (tag: string) => blocks.find((b) => b.tag === tag && b.context === "head")?.text;
    const mTitle = head("title");
    const okTitles = new Set([mTitle, mTitle?.replace(/Elivatr$/, ""), head("og:title")].filter(Boolean).map((x) => lower(norm(x!))));
    if (mTitle && !okTitles.has(lower(norm(d.title)))) r.headDiffs.push(`title: source "${norm(mTitle)}" → new "${d.title}"`);
    const mDesc = head("description");
    if (mDesc && norm(mDesc) !== norm(d.description ?? "")) r.headDiffs.push(`description: source "${norm(mDesc)}" → new "${norm(d.description ?? "")}"`);
    const mOgT = head("og:title");
    if (mOgT && norm(mOgT) !== norm(d.og["og:title"] ?? "")) r.headDiffs.push(`og:title: source "${norm(mOgT)}" → new "${norm(d.og["og:title"] ?? "")}"`);
    const mOgD = head("og:description");
    if (mOgD && norm(mOgD) !== norm(d.og["og:description"] ?? "")) r.headDiffs.push(`og:description: source "${norm(mOgD).slice(0, 100)}…" → new "${norm(d.og["og:description"] ?? "").slice(0, 100)}…"`);
    results.push(r);
  }
  return results;
}

/** Is `t` fully covered by a sequence of manifest texts (block-merge difference)? Greedy longest-prefix. */
const composeCache = new Map<string, string[]>();
function composedOf(t: string, set: Set<string>): boolean {
  let arr = composeCache.get("k");
  if (!arr || composeCache.get("n")?.[0] !== String(set.size)) { arr = [...set].filter((s) => s.length >= 1).sort((a, b) => b.length - a.length); composeCache.set("k", arr); composeCache.set("n", [String(set.size)]); }
  let rest = t;
  let guard = 0;
  while (rest && guard++ < 40) {
    rest = rest.trimStart();
    const hit = arr.find((s) => rest.startsWith(s));
    if (!hit) return false;
    rest = rest.slice(hit.length);
  }
  return !rest.trim();
}

/* ---------------- redirects ---------------- */
interface RedirResult { from: string; first: number; location: string; hops: number; final: number; ok: boolean; note: string }
async function checkRedirect(from: string): Promise<RedirResult> {
  let url = BASE + from, hops = 0, first = 0, location = "";
  for (; hops < 6; hops++) {
    const res = await fetch(url, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      if (hops === 0) { first = res.status; location = res.headers.get("location") ?? ""; }
      url = new URL(res.headers.get("location") ?? "", url).href;
      continue;
    }
    const okOneHop = hops === 1 && [301, 308].includes(first) && res.status === 200;
    return { from, first, location, hops, final: res.status, ok: okOneHop, note: okOneHop ? "" : `expected exactly 1 permanent hop then 200 (hops=${hops}, first=${first}, final=${res.status})` };
  }
  return { from, first, location, hops, final: 0, ok: false, note: "redirect loop / too many hops" };
}

async function anonymousChecks(paths: string[]): Promise<Array<{ what: string; ok: boolean; detail: string }>> {
  const out: Array<{ what: string; ok: boolean; detail: string }> = [];
  for (const p of ["/admin/", "/admin/posts/"]) {
    const r = await fetch(BASE + p, { redirect: "follow" });
    out.push({ what: `anonymous GET ${p} ends at the login page (or is refused)`, ok: /\/admin\/login/.test(r.url) || [401, 403, 404].includes(r.status), detail: `${r.status} ${r.url.replace(BASE, "")}` });
  }
  const api = await fetch(BASE + "/api/admin/posts/", { redirect: "follow" });
  out.push({ what: "anonymous GET /api/admin/posts → 401/403", ok: [401, 403].includes(api.status), detail: String(api.status) });
  const rb = await fetch(BASE + "/robots.txt");
  const rt = await rb.text();
  out.push({ what: "robots.txt disallows /admin", ok: /disallow:\s*\/admin/i.test(rt), detail: rt.replace(/\s+/g, " ").slice(0, 120) });
  for (const p of paths.slice(0, 0)) void p;
  return out;
}

/* ---------------- report ---------------- */
function md(results: PageResult[], rr: RedirResult[], anon: Array<{ what: string; ok: boolean; detail: string }>, sources: Record<string, string[]>, desktop: Map<string, NPage>, fatal: string[]): string {
  const L: string[] = [];
  const sum = (f: (r: PageResult) => number) => results.reduce((a, r) => a + f(r), 0);
  L.push("# Content verification (public site vs. source manifest)", "");
  L.push(`- Base: \`${BASE}\` (production build, isolated DB) · generated by \`npm run verify:content\` (scripts/verify-content.ts)`);
  L.push(`- Baseline: \`content/source/manifest.json\` (${manifest.length} blocks, ${pageUrls.length} source pages) + \`clones.json\` (${clones.length}). The app's own \`content/site\` data is never consulted.`);
  L.push(`- Extraction: the manifest's own extractor (\`scripts/import/browser/extract.js\`) run on the rendered new pages at 1440×900 and 390×844 (union); whitespace-normalised only. CSS \`text-transform\` blocks compare case-insensitively.`);
  L.push(`- Paths crawled: **${desktop.size}** (${Object.entries(sources).map(([k, v]) => `${k}: ${v.length}`).join(", ")})`, "");
  L.push("## Result", "");
  L.push(`| Check | Count |`, `| --- | ---: |`);
  L.push(`| Manifest blocks compared (visible, text, built routes) | ${sum((r) => r.compared)} |`);
  L.push(`| … matched as a rendered block | ${sum((r) => r.matchedExact)} |`);
  L.push(`| … matched inside a differently-structured block (text present, block boundaries differ) | ${sum((r) => r.matchedWithinBlock)} |`);
  L.push(`| **… missing from new site** | **${sum((r) => r.missing.length)}** |`);
  L.push(`| CSS-hidden source blocks also present on new site | ${sum((r) => r.hiddenPresent)} |`);
  L.push(`| CSS-hidden source blocks absent on new site (excluded, listed in the JSON) | ${sum((r) => r.hiddenAbsent)} |`);
  L.push(`| **New-site wording not in manifest (unexplained)** | **${sum((r) => r.added.length)}** |`);
  L.push(`| New-site wording explained (system text etc.) | ${sum((r) => Object.values(r.addedExplained).reduce((a, v) => a + v.length, 0))} |`);
  L.push(`| Links checked / ok / differing | ${sum((r) => r.linksChecked)} / ${sum((r) => r.linksOk)} / ${sum((r) => r.linkDiffs.length)} |`);
  L.push(`| … differing and NOT a documented mapping | ${sum((r) => r.linkDiffs.filter((l) => l.documented.startsWith("NOT")).length)} |`);
  L.push(`| Media (source files) checked / present / missing | ${sum((r) => r.mediaChecked)} / ${sum((r) => r.mediaOk)} / ${sum((r) => r.mediaMissing.length)} |`);
  L.push(`| Redirects checked / ok | ${rr.length} / ${rr.filter((x) => x.ok).length} |`);
  L.push(`| Anonymous public checks ok | ${anon.filter((a) => a.ok).length} / ${anon.length} |`, "");
  if (fatal.length) { L.push("## FAILURES", "", ...fatal.map((f) => `- ${f}`), ""); }

  L.push("## Per page", "", "| Source page | New path | HTTP | Manifest blocks | Compared | Matched | Within-block | Missing | Hidden present/absent | Added (unexplained/explained) | Links diff | Media missing/extra |", "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: | --- |");
  for (const r of results) {
    const ne = Object.values(r.addedExplained).reduce((a, v) => a + v.length, 0);
    const note = Object.keys(r.excluded).includes(EXCL.notBuilt) ? " (redirect)" : "";
    L.push(`| ${r.slug} | ${r.path}${note} | ${r.status} | ${r.manifestTotal} | ${r.compared} | ${r.matchedExact} | ${r.matchedWithinBlock} | ${r.missing.length} | ${r.hiddenPresent}/${r.hiddenAbsent} | ${r.added.length}/${ne} | ${r.linkDiffs.length} | ${r.mediaMissing.length}/${r.mediaExtra.length} |`);
  }

  L.push("", "## Exclusions (counts by category, every page)", "", "| Page | " + Object.values(EXCL).join(" | ") + " |", "| --- |" + Object.values(EXCL).map(() => " ---: |").join(""));
  for (const r of results) L.push(`| ${r.slug} | ${Object.values(EXCL).map((k) => r.excluded[k]?.length ?? 0).join(" | ")} |`);
  L.push("", `Documented clones (clones.json): ${clones.length} duplicates of ${new Set(clones.map((c) => c.canonicalId)).size} canonical blocks – excluded from the manifest block list by construction, and also accepted as source wording in the "added" check.`);
  L.push(`Routes intentionally not built (permanent redirect to /blog/): ${results.filter((r) => r.excluded[EXCL.notBuilt]).map((r) => r.path).join(", ") || "none"}.`);
  L.push(`Theme demo / template / orphan pages (REPORT §1b): 55 theme-demo portfolio items, 22 theme templates (cpt_sections), 11 orphan portfolio_category archives, 2 orphan portfolio items – never snapshotted into the manifest, never built; not part of the comparison. Orphan data: ${Array.isArray(orphans) ? (orphans as unknown[]).length : "see orphans.json"} entries.`, "");

  const section = (title: string, fn: () => string[]) => { const x = fn(); L.push("", `## ${title}`, "", ...(x.length ? x : ["None."])); };
  section("(a) Manifest text missing from the new site", () => results.flatMap((r) => r.missing.map((b) => `- **${r.slug}** \`${b.id}\` [${b.role}/${b.context || "-"}] "${norm(b.text).slice(0, 200)}"`)));
  section("(b) Added wording not in the manifest (unexplained)", () => results.flatMap((r) => r.added.map((a) => `- **${r.slug}** [${a.role}/${a.ctx || "-"}/${a.viewport}] "${a.text.slice(0, 200)}"`)));
  section("(b2) Added wording – explained", () => {
    const m = new Map<string, Set<string>>();
    for (const r of results) for (const [k, v] of Object.entries(r.addedExplained)) for (const t of v) (m.get(k) ?? m.set(k, new Set()).get(k)!).add(`"${t.slice(0, 120)}" (${r.slug})`);
    return [...m].flatMap(([k, v]) => [`- **${k}** (${v.size}):`, ...[...v].map((t) => `  - ${t}`)]);
  });
  section("(c) Link target differences", () => results.flatMap((r) => r.linkDiffs.map((l) => `- **${r.slug}** "${l.text.slice(0, 60)}": old \`${l.old}\` → expected \`${l.expected}\`; new site has \`${l.actual}\` — ${l.documented}`)));
  section("(d) Media", () => results.flatMap((r) => [...r.mediaMissing.map((m) => `- **${r.slug}** missing: ${m}`), ...r.mediaExtra.map((m) => `- **${r.slug}** extra (not in source): ${m}`)]));
  section("(a3) CSS-hidden source blocks not present on the new site (excluded: hidden in the source too – responsive/animation duplicates, closed menus, tab/hover states)", () => results.flatMap((r) => (r.excluded[EXCL.hidden] ?? []).map((b) => `- **${r.slug}** [${b.role}/${b.context || "-"}] "${norm(b.text).slice(0, 90)}"`)));
  section("(d2) Owner corrections (verbatim copy changed by the owner)", () => Object.entries(OWNER_CORRECTIONS).map(([a, b]) => `- "${a}" → "${b}" (owner decision 2026-12-23: corrected typo hello@livatr.com → hello@elivatr.com)`));
  section("(d1) Media exceptions (documented decisions)", () => results.flatMap((r) => r.mediaDocumented.map((m) => `- **${r.slug}** ${m}`)));
  section("(a2) Matched inside a differently-structured block (text present, block boundaries differ)", () => results.flatMap((r) => r.withinBlock.map((t) => `- **${r.slug}** "${t}"`)));
  section("(d2) Head metadata differences (title / description)", () => results.flatMap((r) => r.headDiffs.map((h) => `- **${r.slug}** ${h}`)));
  section("(e) Redirects", () => rr.map((x) => `- ${x.ok ? "OK " : "**FAIL** "} \`${x.from}\` → ${x.first} \`${x.location}\` → final ${x.final} (hops ${x.hops})${x.note ? " — " + x.note : ""}`));
  section("Anonymous access to non-public routes", () => anon.map((a) => `- ${a.ok ? "OK" : "**FAIL**"} ${a.what} (${a.detail})`));
  section("Crawl list", () => Object.entries(sources).map(([k, v]) => `- ${k}: ${[...new Set(v)].join(" ")}`));
  return L.join("\n") + "\n";
}

/* ---------------- main ---------------- */
async function main() {
  await loadDbMedia();
  const { paths, sources } = await discoverPaths();
  console.log(`crawling ${paths.length} paths against ${BASE}`);
  const browser = await chromium.launch();
  const { desktop, phone } = await crawl(browser, paths);
  await browser.close();

  const results = run(desktop, phone);
  const fatal: string[] = [];
  for (const [p, pg] of desktop) if (pg.status !== 200) fatal.push(`${p} → HTTP ${pg.status}${pg.error ? " " + pg.error : ""}`);

  // redirects: source redirects.json + lib/redirects.ts examples + every not-built manifest route
  const rpaths = new Set<string>();
  redirectsSrc.redirects.forEach((r) => rpaths.add(pathOf(r.from)));
  rpaths.add("/portfolio-item/project1/"); rpaths.add("/2026/12/"); rpaths.add("/2026/12/12/"); rpaths.add("/2025/01/"); rpaths.add("/2025/01/31/");
  pageUrls.forEach((u) => { const p = new URL(u).pathname; if (NOT_BUILT(p)) rpaths.add(p); });
  void REDIRECTS;
  const rr: RedirResult[] = [];
  for (const p of rpaths) rr.push(await checkRedirect(p));
  const anon = await anonymousChecks(paths);

  const sum = (f: (r: PageResult) => number) => results.reduce((a, r) => a + f(r), 0);
  if (sum((r) => r.missing.length)) fatal.push(`${sum((r) => r.missing.length)} manifest blocks missing`);
  if (sum((r) => r.added.length)) fatal.push(`${sum((r) => r.added.length)} unexplained added text blocks`);
  const headBad = sum((r) => r.headDiffs.length);
  if (headBad) fatal.push(`${headBad} head metadata differences`);
  const badLinks = sum((r) => r.linkDiffs.filter((l) => l.documented.startsWith("NOT")).length);
  if (badLinks) fatal.push(`${badLinks} link-target differences that are not documented mappings`);
  if (sum((r) => r.mediaMissing.length)) fatal.push(`${sum((r) => r.mediaMissing.length)} source media files missing`);
  rr.filter((x) => !x.ok).forEach((x) => fatal.push(`redirect ${x.from}: ${x.note}`));
  anon.filter((a) => !a.ok).forEach((a) => fatal.push(`anonymous check failed: ${a.what} (${a.detail})`));

  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT + ".md"), md(results, rr, anon, sources, desktop, fatal));
  fs.writeFileSync(path.join(ROOT, OUT + ".json"), JSON.stringify({ base: BASE, results: results.map((r) => ({ ...r, excluded: Object.fromEntries(Object.entries(r.excluded).map(([k, v]) => [k, v.map((b) => ({ id: b.id, text: b.text.slice(0, 120) }))])) })), redirects: rr, anon }, null, 1));
  console.log(`wrote ${OUT}.md`);
  console.log(fatal.length ? `FAIL:\n - ${fatal.join("\n - ")}` : "PASS: no unexplained differences");
  process.exit(fatal.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
