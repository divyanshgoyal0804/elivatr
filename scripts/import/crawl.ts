import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { DIRS, FILES, ORIGIN, USER_AGENT, VIEWPORTS, type ViewportName } from "./config";
import type { RawBlock, RawForm, RawLink, RawMedia, RevealRecord, SeoData, ViewportCapture } from "./types";
import { canonicalUrl, exists, pageSlug, polite, politeFetch, readJson, sleep, writeJson } from "./util";

export interface SitemapEntry {
  url: string;
  type: string; // sitemap name, e.g. "page", "post", "portfolio"
  lastmod?: string;
}

export async function discoverSitemaps(): Promise<SitemapEntry[]> {
  const res = await politeFetch(`${ORIGIN}/sitemap_index.xml`);
  const idx = await res.text();
  const maps = [...idx.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!).filter(Boolean);
  const out: SitemapEntry[] = [];
  for (const m of maps) {
    const r = await politeFetch(m);
    const xml = await r.text();
    const type = (m.split("/").pop() ?? "").replace(/-sitemap\.xml$/, "");
    for (const block of xml.split("<url>").slice(1)) {
      const loc = /<loc>([^<]+)<\/loc>/.exec(block)?.[1];
      const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(block)?.[1];
      if (loc) out.push({ url: loc, type, lastmod });
    }
  }
  writeJson(FILES.sitemaps, { fetchedFrom: `${ORIGIN}/sitemap_index.xml`, sitemaps: maps, entries: out });
  return out;
}

const extractSrc = () => fs.readFileSync(DIRS.browserScript, "utf8");

async function autoScroll(page: Page, vh: number): Promise<number> {
  return page.evaluate(async (step) => {
    const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let y = 0;
    let guard = 0;
    while (y < document.documentElement.scrollHeight && guard++ < 200) {
      window.scrollTo(0, y);
      await sleepMs(220);
      y += step;
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleepMs(500);
    return document.documentElement.scrollHeight;
  }, Math.round(vh * 0.6));
}

async function settle(page: Page, vh: number): Promise<number> {
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => undefined);
  let h = await autoScroll(page, vh);
  const hasCounters = await page.evaluate(() => !!document.querySelector(".elementor-counter, [data-to-value]"));
  await sleep(hasCounters ? 4500 : 1200);
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => undefined);
  h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(500);
  return h;
}

type Extract = {
  blocks: () => RawBlock[];
  media: () => RawMedia[];
  links: () => RawLink[];
  forms: () => RawForm[];
  seo: () => SeoData;
  revealTargets: () => Array<{ kind: string; selector: string; text: string; ctx: string }>;
};

function blockKey(b: { selector: string; text: string; href?: string }, seen: Map<string, number>): string {
  const base = `${b.selector}||${b.text}||${b.href ?? ""}`;
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  return `${base}#${n}`;
}

async function visibleKeys(page: Page): Promise<Set<string>> {
  const blocks = await page.evaluate(() => (window as unknown as { __elivatrExtract: Extract }).__elivatrExtract.blocks());
  const seen = new Map<string, number>();
  const set = new Set<string>();
  for (const b of blocks) {
    const k = blockKey(b, seen);
    if (b.visible) set.add(k);
  }
  return set;
}

async function runReveals(page: Page, base: Set<string>, slug: string, vp: ViewportName, outDir: string, errors: string[], includeChrome: boolean): Promise<RevealRecord[]> {
  const records: RevealRecord[] = [];
  const done = new Set<string>();
  const startUrl = page.url();
  let known = new Set(base);
  for (let round = 0; round < 2; round++) {
    const targets = await page.evaluate(() => (window as unknown as { __elivatrExtract: Extract }).__elivatrExtract.revealTargets());
    let n = 0;
    for (const t of targets) {
      // site chrome (header/menu/off-canvas/footer) is identical on every page: probe it on the home page only
      if (!includeChrome && /^(header|sticky-header|off-canvas|footer|whatsapp-widget)$/.test(t.ctx)) continue;
      const id = `${t.kind}|${t.selector}`;
      if (done.has(id) || n >= (includeChrome ? 16 : 10)) continue;
      done.add(id);
      n++;
      const rec: RevealRecord = { kind: t.kind, selector: t.selector, text: t.text, newlyVisible: [] };
      try {
        const loc = page.locator(t.selector).first();
        await loc.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => undefined);
        await loc.hover({ timeout: 1500 }).catch(() => undefined);
        if (t.kind !== "menu-hover") {
          const ok = await loc.click({ timeout: 1200, noWaitAfter: true }).then(() => true, () => false);
          // overlays (sticky header, animation layers) can swallow the pointer click: fall back to a DOM click
          if (!ok) await loc.evaluate((el) => (el as HTMLElement).click()).catch((e: Error) => { rec.error = e.message.split("\n")[0]; });
        }
        await sleep(450);
        const now = await visibleKeys(page);
        for (const k of now) if (!known.has(k)) rec.newlyVisible.push(k);
        if (rec.newlyVisible.length > 0) {
          const shot = `state-${vp}-${records.length + 1}-${t.kind}.jpg`;
          fs.mkdirSync(path.join(outDir, "states"), { recursive: true });
          await page.screenshot({ path: path.join(outDir, "states", shot), type: "jpeg", quality: 60 }).catch(() => undefined);
          rec.stateShot = `states/${shot}`;
          known = new Set([...known, ...now]);
        }
      } catch (e) {
        rec.error = (e as Error).message.split("\n")[0];
      }
      records.push(rec);
      if (page.url() !== startUrl && !page.url().startsWith(startUrl.split("#")[0]!)) {
        errors.push(`reveal ${id} navigated to ${page.url()}; returning`);
        await page.goto(startUrl, { waitUntil: "domcontentloaded" }).catch(() => undefined);
        await settle(page, VIEWPORTS[vp].height);
      }
      await page.keyboard.press("Escape").catch(() => undefined);
    }
    if (n === 0) break;
  }
  void slug;
  return records;
}

export async function captureViewport(ctx: BrowserContext, url: string, vp: ViewportName, outDir: string): Promise<ViewportCapture> {
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 160)}`));
  await page.addInitScript({ content: "window.__name = window.__name || function (f) { return f; };" });
  await page.addInitScript({ content: extractSrc() });
  await polite();
  const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }).catch((e: Error) => {
    errors.push(`goto: ${e.message.split("\n")[0]}`);
    return null;
  });
  const status = resp?.status() ?? 0;
  const vh = VIEWPORTS[vp].height;
  const docHeight = await settle(page, vh);
  const finalUrl = page.url();

  const ex = <T,>(fn: keyof Extract) => page.evaluate((f) => (window as unknown as { __elivatrExtract: Record<string, () => unknown> }).__elivatrExtract[f]!() as T, fn);
  const blocks = await ex<RawBlock[]>("blocks");
  const media = await ex<RawMedia[]>("media");
  const links = await ex<RawLink[]>("links");
  const forms = await ex<RawForm[]>("forms");
  const seo = await ex<SeoData>("seo");
  seo.status = status;
  seo.finalUrl = finalUrl;
  const innerText = await page.evaluate(() => document.body.innerText);
  const html = await page.content();

  fs.mkdirSync(outDir, { recursive: true });
  const suffix = vp === "desktop" ? "" : ".phone";
  fs.writeFileSync(path.join(outDir, `page${suffix}.html`), html);
  fs.writeFileSync(path.join(outDir, `text${suffix}.txt`), innerText);
  await page.screenshot({ path: path.join(outDir, `${vp}.jpg`), type: "jpeg", quality: 68, fullPage: true, timeout: 90000 }).catch((e: Error) => errors.push(`screenshot: ${e.message.split("\n")[0]}`));
  if (vp === "desktop") writeJson(path.join(outDir, "seo.json"), seo);

  const base = await visibleKeys(page);
  const reveals = status === 200 ? await runReveals(page, base, pageSlug(url), vp, outDir, errors, pageSlug(url) === "home") : [];
  await page.close();
  return { viewport: vp, width: VIEWPORTS[vp].width, status, finalUrl, blocks, media, links, forms, seo, reveals, innerTextLength: innerText.length, documentHeight: docHeight, errors };
}

export interface RedirectRecord {
  from: string;
  to: string;
  status: number;
}

/** Cheap read-only probe so redirecting URLs are recorded instead of being snapshotted twice. */
async function probeRedirect(url: string): Promise<RedirectRecord | null> {
  try {
    const res = await politeFetch(url, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      const to = loc ? canonicalUrl(loc, url) ?? new URL(loc, url).href : null;
      if (to && to !== url) return { from: url, to, status: res.status };
    }
  } catch {
    /* fall through: let the browser decide */
  }
  return null;
}

export interface CrawlResult {
  url: string;
  slug: string;
  finalUrl: string;
  status: number;
  linksTo: string[];
}

export async function crawl(opts: { seeds: string[]; only?: string[]; reuse: boolean; limit?: number }): Promise<Map<string, CrawlResult>> {
  const browser: Browser = await chromium.launch();
  const ctxs: Record<ViewportName, BrowserContext> = {
    desktop: await browser.newContext({ viewport: VIEWPORTS.desktop, userAgent: USER_AGENT }),
    phone: await browser.newContext({ viewport: VIEWPORTS.phone, userAgent: USER_AGENT, isMobile: true, hasTouch: true }),
  };
  const results = new Map<string, CrawlResult>();
  const redirects: RedirectRecord[] = exists(FILES.redirects) ? readJson<{ redirects: RedirectRecord[] }>(FILES.redirects).redirects : [];
  const queue: string[] = [];
  const queued = new Set<string>();
  const add = (u: string | null) => {
    if (u && !queued.has(u)) {
      queued.add(u);
      queue.push(u);
    }
  };
  // Home first so reachability is computed from rendered navigation, then the rest of the seeds.
  add(canonicalUrl(`${ORIGIN}/`));
  for (const s of opts.seeds) add(canonicalUrl(s));

  while (queue.length) {
    const url = queue.shift()!;
    const slug = pageSlug(url);
    if (opts.only && !opts.only.includes(slug)) continue;
    if (opts.limit && results.size >= opts.limit) break;
    const dir = path.join(DIRS.snapshot, slug);
    if (!exists(path.join(dir, "capture.desktop.json"))) {
      const known = redirects.find((r) => r.from === url);
      const rd = known ?? (await probeRedirect(url));
      if (rd) {
        if (!known) redirects.push(rd);
        console.log(`[crawl] ${slug} redirects ${rd.status} -> ${rd.to}`);
        add(canonicalUrl(rd.to));
        writeJson(FILES.redirects, { redirects });
        continue;
      }
    }
    const capFiles = { desktop: path.join(dir, "capture.desktop.json"), phone: path.join(dir, "capture.phone.json") };
    const caps: Partial<Record<ViewportName, ViewportCapture>> = {};
    for (const vp of ["desktop", "phone"] as ViewportName[]) {
      if (opts.reuse && exists(capFiles[vp])) {
        caps[vp] = readJson<ViewportCapture>(capFiles[vp]);
        continue;
      }
      process.stdout.write(`[crawl] ${slug} @${vp} … `);
      try {
        const cap = await captureViewport(ctxs[vp], url, vp, dir);
        caps[vp] = cap;
        writeJson(capFiles[vp], cap);
        console.log(`status ${cap.status}, blocks ${cap.blocks.length}, media ${cap.media.length}, reveals ${cap.reveals.length}`);
      } catch (e) {
        console.log(`FAILED ${(e as Error).message.split("\n")[0]}`);
      }
    }
    const d = caps.desktop;
    const linkSet = new Set<string>();
    for (const cap of [caps.desktop, caps.phone]) {
      if (!cap) continue;
      for (const l of cap.links) {
        const c = l.abs ? canonicalUrl(l.abs) : null;
        if (c) {
          linkSet.add(c);
          // theme demo chains (prev/next project, project index) hang off real portfolio pages: record but do not crawl
          const demoEdge = /^\/portfolio-item\//.test(new URL(url).pathname) && /^\/(portfolio-item|standard-list)\//.test(new URL(c).pathname);
          if (!demoEdge) add(c);
        }
      }
    }
    results.set(url, { url, slug, finalUrl: d?.finalUrl ?? url, status: d?.status ?? 0, linksTo: [...linkSet] });
  }
  await browser.close();
  return results;
}
