import { expect, test, type Page } from "@playwright/test";

/**
 * Owner rule (2026-12-23): "repeating images on the same page are a strict no; 1 or 2 images can repeat once if required
 * for design." On every public route, at 1440 and 390: no source image may render more than twice, and at most 2 images
 * may render twice. Counts <img> (src and srcset), <picture><source>, and CSS background images; /_next/image?url= and
 * size variants (-640 / -1280) resolve to the one source file. Marquee clones, hidden or not, count too.
 */
const SERVICES = ["/brand-identity/", "/packaging-design/", "/social-media-marketing/", "/google-meta-ads/", "/website-development/", "/seo/"];
const WORK = ["/blum-ice-cream/", "/chandigarh-sweets-packging-design/", "/fineart-packaging-design/", "/nasha-nawab-whisky-packging-design/", "/saldah-ad-whisky-packaging/", "/saldah-whisky-packging-design/", "/whisky-packging-design/"];
const ARTICLES = ["/how-to-choose-the-right-social-media-marketing-agency-in-noida/", "/social-media-marketing-agency-in-noida-2/"];
const ARCHIVES = ["/blog/", "/category/social-media-marketing/", "/tag/social-media-marketing/", "/tag/social-media-marketing-agency-in-noida/", "/author/elivatr/", "/author/thegauravpy/"];
const ROUTES = ["/", "/work/", "/about/", "/case-studies/", "/portfolio-item/about-intraglobe/", "/contact/", "/career/", "/privacy-policy/", "/terms-of-service/", ...SERVICES, ...WORK, ...ARTICLES, ...ARCHIVES];

/** Every image reference in the DOM, resolved to its source-file key. */
async function imageKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const key = (u: string): string | null => {
      if (!u || u.startsWith("data:")) return null;
      let url: URL;
      try { url = new URL(u, location.origin); } catch { return null; }
      if (url.pathname.startsWith("/_next/image")) url = new URL(url.searchParams.get("url") ?? "", location.origin);
      const cms = /^\/media\/([0-9a-f-]{36})\//.exec(url.pathname);
      if (cms) return "cms:" + cms[1];
      const base = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      return base.replace(/\.[a-z0-9]+$/i, "").replace(/-(640|1280)$/, "").toLowerCase() || null;
    };
    const first = (srcset: string) => srcset.split(",")[0]?.trim().split(/\s+/)[0] ?? "";
    const out: string[] = [];
    document.querySelectorAll("img").forEach((i) => {
      const k = key(i.getAttribute("src") ?? "") ?? key(first(i.getAttribute("srcset") ?? ""));
      if (k) out.push(k);
    });
    document.querySelectorAll("picture").forEach((p) => {
      if (p.querySelector("img")) return; // the <img> already counts this picture once
      const k = key(first(p.querySelector("source")?.getAttribute("srcset") ?? ""));
      if (k) out.push(k);
    });
    document.querySelectorAll<HTMLElement>("body *").forEach((e) => {
      for (const pseudo of [null, "::before", "::after"]) {
        const bg = getComputedStyle(e, pseudo).backgroundImage;
        for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) { const k = key(m[1]!); if (k) out.push(k); }
      }
    });
    return out;
  });
}

function violations(keys: string[]): string[] {
  const n = new Map<string, number>();
  for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
  const bad: string[] = [];
  const twice = [...n].filter(([, c]) => c === 2).map(([k]) => k);
  for (const [k, c] of n) if (c > 2) bad.push(`${k} ×${c}`);
  if (twice.length > 2) bad.push(`${twice.length} images render twice (max 2): ${twice.join(", ")}`);
  return bad;
}

for (const width of [1440, 390]) {
  test(`no repeated images on any public route at ${width}px`, async ({ page }) => {
    test.setTimeout(10 * 60_000);
    await page.setViewportSize({ width, height: 900 });
    const bad: string[] = [];
    for (const route of ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForLoadState("load", { timeout: 20_000 }).catch(() => undefined);
      await page.waitForTimeout(700); // client-rendered parts (marquee, menus) have mounted
      const keys = await imageKeys(page);
      if (keys.length < 2 && route !== "/privacy-policy/" && route !== "/terms-of-service/" && route !== "/contact/" && route !== "/career/") bad.push(`${route} @${width}: image census found ${keys.length} images (guard not seeing the page)`);
      for (const v of violations(keys)) bad.push(`${route} @${width}: ${v}`);
    }
    expect(bad).toEqual([]);
  });
}

test("no repeated images with JavaScript off or reduced motion either", async ({ browser }) => {
  test.setTimeout(5 * 60_000);
  const bad: string[] = [];
  for (const opts of [{ javaScriptEnabled: false }, { reducedMotion: "reduce" as const }]) {
    const ctx = await browser.newContext({ ...opts, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    for (const route of ["/", "/about/", ...SERVICES, "/work/", ...WORK]) {
      await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      for (const v of violations(await imageKeys(page))) bad.push(`${route} ${JSON.stringify(opts)}: ${v}`);
    }
    await ctx.close();
  }
  expect(bad).toEqual([]);
});
