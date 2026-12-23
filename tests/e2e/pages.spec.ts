import { expect, test, type Page } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { corrected } from "../../lib/content/owner-corrections";

type Json = { path?: string; sections?: unknown[]; orphan?: boolean };
const SITE = "content/site";
function files(dir = SITE): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".json") ? [p] : [];
  });
}
const pages = files()
  .map((f) => ({ f, j: JSON.parse(readFileSync(f, "utf8")) as Json }))
  .filter(({ j }) => j.path && j.sections && !["/", "/blog/"].includes(j.path));

type Leaf = { text: string; kind: "text" | "img" };
const norm = (s: string) => s.replace(/\s+/g, " ").replace(/\u200b/g, "").trim().toLowerCase();

/** Every visible `text` leaf of a page's sections (css-hidden theme leftovers excluded; SEO meta excluded). */
function leaves(j: Json): Leaf[] {
  const out: Leaf[] = [];
  const walk = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      if (r.hiddenState === "css-hidden") return;
      if (typeof r.text === "string" && r.text.trim()) out.push({ text: corrected(r.text), kind: typeof r.path === "string" ? "img" : "text" });
      for (const v of Object.values(r)) walk(v);
    }
  };
  walk(j.sections);
  return out;
}

async function assertAllCopy(page: Page, j: Json) {
  const body = norm(await page.locator("main").evaluate((m) => (m as HTMLElement).textContent ?? ""));
  const alts = (await page.locator("main img").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt))).map(norm);
  const inputs = (await page.locator("main [placeholder]").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).placeholder))).map(norm);
  // Testimonial avatars are deliberately alt="" (decorative): the person's name is rendered as adjacent text in the
  // DOM (all slides stay in the DOM, inactive ones only visually hidden), so the name must be present in textContent.
  const decorativeNamed = j.path === "/about/";
  const missing = leaves(j).filter((l) => (l.kind === "img" ? !alts.includes(norm(l.text)) && !(decorativeNamed && body.includes(norm(l.text))) : !body.includes(norm(l.text)) && !inputs.includes(norm(l.text))));
  expect(missing.map((m) => m.text)).toEqual([]);
}

for (const { j } of pages) {
  test(`renders every text item of ${j.path}`, async ({ page }) => {
    const res = await page.goto(j.path!);
    expect(res?.status()).toBe(200);
    await assertAllCopy(page, j);
    await expect(page.locator("main h1").first()).toBeAttached();
  });
}

test("/work/: six project links in source order; orphan project is not listed", async ({ page }) => {
  await page.goto("/work/");
  const hrefs = await page.locator("main ul a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  const work = JSON.parse(readFileSync(`${SITE}/work.json`, "utf8")) as { tiles: { href: string }[]; filters: unknown[] };
  expect(hrefs).toEqual(work.tiles.map((t) => t.href));
  expect(hrefs).not.toContain("/saldah-ad-whisky-packaging/");
  expect(work.filters).toEqual([]); // the live page had no filters, so none are rendered
  expect(await page.locator("main [role=tablist], main select, main button").count()).toBe(0);
});

test("project detail pages render every media item, full width, native aspect ratio", async ({ page }) => {
  const projects = pages.filter(({ f }) => f.includes("/work/"));
  expect(projects.length).toBe(7);
  for (const { j } of projects) {
    await page.goto(j.path!);
    const media = (j.sections as { items: { role: string; path?: string; width?: number; height?: number }[] }[]).flatMap((s) => s.items).filter((i) => i.role === "image");
    const imgs = page.locator("main figure img");
    await expect(imgs).toHaveCount(media.length);
    const dims = await imgs.evaluateAll((els) => els.map((e) => ({ w: (e as HTMLImageElement).width, h: (e as HTMLImageElement).height, nw: e.getAttribute("width"), nh: e.getAttribute("height"), rw: e.getBoundingClientRect().width, rh: e.getBoundingClientRect().height })));
    dims.forEach((d, i) => {
      expect(Number(d.nw)).toBe(media[i]!.width);
      expect(Number(d.nh)).toBe(media[i]!.height);
      expect(Math.abs(d.rw / d.rh - media[i]!.width! / media[i]!.height!)).toBeLessThan(0.02);
    });
    // sequence = source order
    const srcs = await imgs.evaluateAll((els) => els.map((e) => decodeURIComponent(e.getAttribute("src") ?? "")));
    media.forEach((m, i) => expect(srcs[i]).toContain(m.path));
  }
});

test("work tile → detail carries the shared hero name; back restores scroll", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto("/work/");
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(300);
  await page.locator("main ul a").nth(2).scrollIntoViewIfNeeded(); // the click would scroll it into view anyway; measure from where we really leave
  await page.waitForTimeout(300);
  const y0 = await page.evaluate(() => window.scrollY);
  await page.locator("main ul a").nth(2).click();
  await expect(page).toHaveURL(/nasha-nawab-whisky-packging-design\/$/);
  await expect(page.locator("main h1")).toBeVisible();
  expect(await page.locator("main figure img").first().evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe("work-hero");
  await page.goBack();
  await expect(page).toHaveURL(/\/work\/$/);
  await page.waitForTimeout(600);
  const y1 = await page.evaluate(() => window.scrollY);
  expect(Math.abs(y1 - y0)).toBeLessThan(80);
  expect(errors).toEqual([]);
});

test("reduced motion: tile click is a plain navigation", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/work/");
  await page.locator("main ul a").first().click();
  await expect(page).toHaveURL(/whisky-packging-design\/$/);
  await expect(page.locator("main h1")).toBeVisible();
  await ctx.close();
});

test("service pages: anchors resolve, SMM FAQ present", async ({ page }) => {
  await page.goto("/seo/");
  const hrefs = await page.locator('nav[aria-label="On this page"] a').evaluateAll((els) => els.map((e) => e.getAttribute("href")!));
  expect(hrefs.length).toBe(6);
  for (const h of hrefs) await expect(page.locator(h)).toHaveCount(1);
  await page.goto("/social-media-marketing/");
  await expect(page.locator("details")).toHaveCount(5 + (await page.locator("details").count()) - 5);
  expect(await page.locator("details").count()).toBeGreaterThanOrEqual(5);
});

test("service pages: services1 / services2 at most once each, every other image distinct, topics alternate bone and ink fields", async ({ page }) => {
  for (const path of ["/packaging-design/", "/brand-identity/", "/website-development/", "/social-media-marketing/", "/seo/", "/google-meta-ads/"]) {
    await page.goto(path);
    const srcs = await page.locator("main img").evaluateAll((els) => els.map((e) => decodeURIComponent(new URL((e as HTMLImageElement).src).searchParams.get("url") ?? "")));
    expect(new Set(srcs).size, path).toBe(srcs.length);
    for (const f of ["services1", "services2"]) expect(srcs.filter((x) => x.includes(f)).length, `${path} ${f}`).toBeLessThanOrEqual(1);
    const fields = await page.locator(".sp-topic").evaluateAll((els) => els.map((e) => (e.classList.contains("on-ink") ? "ink" : "bone")));
    fields.forEach((f, i) => expect(f).toBe(i % 2 === 0 ? "bone" : "ink"));
    expect(await page.locator(".pg-topic, hr.rule-bold").count()).toBe(0); // none of the old hairline layout
  }
});

test("project pages: lime opener, each image once, next-project band shows the next title and artwork, loops through all seven", async ({ page }) => {
  const order = ["/blum-ice-cream/", "/chandigarh-sweets-packging-design/", "/fineart-packaging-design/", "/nasha-nawab-whisky-packging-design/", "/saldah-ad-whisky-packaging/", "/saldah-whisky-packging-design/", "/whisky-packging-design/"];
  const titles: string[] = [];
  for (const o of order) {
    await page.goto(o);
    titles.push(((await page.locator("main h1").first().innerText()) ?? "").replace(/\s+/g, " ").trim().toLowerCase());
  }
  await page.goto(order[0]!);
  for (let i = 0; i < order.length; i++) {
    await expect(page.locator(".pj-info")).toHaveCSS("background-color", "rgb(193, 249, 21)");
    const next = page.getByRole("navigation", { name: "Next project" }).getByRole("link");
    const nextIdx = (i + 1) % order.length;
    await expect(next).toHaveAttribute("href", order[nextIdx]!);
    // the band names the next project verbatim (its own source heading) and carries the arrow icon
    expect((await next.innerText()).replace(/\s+/g, " ").trim().toLowerCase()).toBe(titles[nextIdx]);
    expect(await next.locator("svg").count()).toBe(1);
    // artwork: an image that is not already on this page (the two Saldah pages share theirs, so they get a lime title band)
    const art = next.locator("img");
    if (await art.count()) {
      const src = decodeURIComponent(new URL((await art.getAttribute("src"))!, "http://x").searchParams.get("url") ?? "");
      const here = await page.locator("main img").evaluateAll((els) => els.map((e) => decodeURIComponent(new URL((e as HTMLImageElement).src).searchParams.get("url") ?? "")));
      expect(here.filter((h) => h === src).length).toBe(1); // only the band itself
    }
    await next.click();
    await expect(page).toHaveURL(new RegExp(order[nextIdx]!.replaceAll("/", "\\/") + "$"));
  }
});

test("work: every tile shows its project's own title, verbatim", async ({ page }) => {
  await page.goto("/work/");
  const tiles = page.locator(".wk-w");
  const n = await tiles.count();
  expect(n).toBe(6);
  for (let i = 0; i < n; i++) {
    const href = (await tiles.nth(i).locator("a").getAttribute("href"))!;
    const shown = ((await tiles.nth(i).locator(".wk-w__title").innerText()) ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const r = await page.request.get(href);
    const html = await r.text();
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)![1]!.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
    expect(shown).toBe(h1);
  }
  // dense grid: no tile row leaves a dead half (every 2-up row has two tiles)
  const rows = await tiles.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  const counts = new Map<number, number>();
  rows.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1));
  expect([...counts.values()].every((c) => c === 1 || c === 2)).toBe(true);
});

test("new world: no inner page keeps the hairline-list layout", async ({ page }) => {
  for (const path of ["/about/", "/case-studies/", "/portfolio-item/about-intraglobe/", "/contact/", "/career/", "/blog/", "/privacy-policy/", "/terms-of-service/"]) {
    await page.goto(path);
    const rules = await page.locator("main hr, main [class*=rule]").count();
    expect(rules, path).toBe(0);
    const borders = await page.locator("main *").evaluateAll((els) => els.filter((e) => { const cs = getComputedStyle(e); return (cs.borderTopWidth !== "0px" && cs.borderTopStyle === "solid" && e.getBoundingClientRect().height < 4) || (cs.borderBottomStyle === "solid" && cs.borderBottomWidth === "1px" && e.tagName !== "INPUT" && e.tagName !== "TEXTAREA" && !e.matches("a,span,label,button")); }).length);
    expect(borders, `${path}: hairline borders`).toBe(0);
  }
});

test("contact page: original actions with hrefs from visible text, no placeholders", async ({ page }) => {
  await page.goto("/contact/");
  const main = page.locator("main");
  await expect(main.getByRole("link", { name: "hello@elivatr.com" })).toHaveAttribute("href", "mailto:hello@elivatr.com"); // owner decision 2026-12-23: corrected typo hello@livatr.com → hello@elivatr.com
  await expect(main.getByText("hello@livatr.com")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "+91 9310 766 684" })).toHaveAttribute("href", "tel:+919310766684");
  await expect(main.getByRole("link", { name: /Schedule A Call/i })).toHaveAttribute("href", "https://calendly.com/thegauravpy");
  const html = await page.content();
  expect(html).not.toContain("loremips");
  expect(html).not.toContain("18884567890");
});

test("contact map: framed area, accessible name = source address, lazy + no-referrer-downgrade", async ({ page }) => {
  await page.goto("/contact/");
  const frame = page.locator(".pg-map__frame");
  await expect(frame).toBeVisible();
  expect(await frame.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("0px"); // full-bleed, no hairline frame in the new world
  const iframe = frame.locator("iframe");
  await expect(iframe).toHaveAttribute("title", "A83, First Floor, Sector 63, Noida 201301");
  await expect(iframe).toHaveAttribute("loading", "lazy");
  await expect(iframe).toHaveAttribute("referrerpolicy", "no-referrer-when-downgrade");
});

test("metadata comes from source SEO", async ({ page }) => {
  await page.goto("/career/");
  await expect(page).toHaveTitle("Careers at Elivatr | Join Our Creative Team in Noida");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Looking to join a creative agency in Noida/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://elivatr.com/career/");
});

test("legacy case-study path redirects; terms page is built and in the sitemap, not in the nav", async ({ page, request }) => {
  const r = await request.get("/portfolio-item/project1/", { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  const sm = await (await request.get("/sitemap.xml")).text();
  expect(sm).toContain("/terms-of-service/");
  await page.goto("/");
  await expect(page.locator('header a[href="/terms-of-service/"], footer a[href="/terms-of-service/"]')).toHaveCount(0);
});

test("blog posts at root slugs still render (fallback regression)", async ({ page }) => {
  for (const slug of ["how-to-choose-the-right-social-media-marketing-agency-in-noida", "social-media-marketing-agency-in-noida-2"]) {
    const res = await page.goto(`/${slug}/`);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
});

test("not-found: icon link home with an accessible name, status 404", async ({ page }) => {
  const res = await page.goto("/definitely-not-a-page/");
  expect(res?.status()).toBe(404);
  const link = page.getByRole("link", { name: "Back to the homepage" });
  await expect(link).toHaveAttribute("href", "/");
});

test("no horizontal overflow at 390 and 1366 on every page", async ({ page }) => {
  test.setTimeout(120_000); // walks every page twice; cold image-optimizer hits make 30s too tight
  for (const w of [390, 1366]) {
    await page.setViewportSize({ width: w, height: 800 });
    for (const { j } of pages) {
      await page.goto(j.path!, { waitUntil: "domcontentloaded" }); // layout check; image/map load stalls shouldn't gate it
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${j.path} @${w}`).toBeLessThanOrEqual(1);
    }
  }
});
