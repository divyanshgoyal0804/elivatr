import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

type Leaf = { text: string; kind: "text" | "img" };

/** Every `text` leaf of home.json except SEO meta and the blog card (rendered from the DB, not static copy). */
function leaves(): Leaf[] {
  const home = JSON.parse(readFileSync("content/site/home.json", "utf8"));
  const out: Leaf[] = [];
  const skip = new Set(["seo", "sections", "servicesHeading"]);
  const walk = (o: unknown, key = "") => {
    // Work tile alts / testimonial avatar alts are carried by adjacent title / name text instead.
    if (key === "tiles" || key === "image" || key === "blogCard") return;
    if (Array.isArray(o)) return o.forEach((x) => walk(x, key));
    if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      if (typeof r.text === "string" && r.text.trim()) out.push({ text: r.text, kind: typeof r.path === "string" ? "img" : "text" });
      for (const [k, v] of Object.entries(r)) walk(v, k);
    }
  };
  for (const [k, v] of Object.entries(home)) if (!skip.has(k)) walk(v, k);
  return out;
}

const norm = (s: string) => s.replace(/\s+/g, " ").replace(/\u200b/g, "").trim().toLowerCase();

async function assertAllCopy(page: import("@playwright/test").Page) {
  const body = norm(await page.locator("main").evaluate((m) => (m as HTMLElement).textContent ?? ""));
  const alts = (await page.locator("main img").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt))).map(norm);
  const missing = leaves().filter((l) => (l.kind === "img" ? !alts.includes(norm(l.text)) : !body.includes(norm(l.text))));
  expect(missing.map((m) => m.text)).toEqual([]);
}

test("renders every home.json text item", async ({ page }) => {
  await page.goto("/");
  await assertAllCopy(page);
});

// Chrome notes unused <link rel=preload> for CSS of inner pages that next/link prefetches from the homepage; benign.
// Chrome logs this when a preloaded stylesheet/font (a weight or subset the page has not painted yet) is idle ~3 s after load; it depends on test timing, not on a defect.
const PREFETCH_PRELOAD = /_next\/static\/(css|media)\/.*was preloaded using link preload but not used/;

test("reduced motion shows all content, no console errors", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !PREFETCH_PRELOAD.test(m.text())) errs.push(m.text()); });
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto("/");
  await page.waitForTimeout(500);
  await assertAllCopy(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errs).toEqual([]);
  await ctx.close();
});

test("no JS: copy readable, testimonials all listed", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/", { waitUntil: "domcontentloaded" }); // no-JS eagerly loads every image; don't gate on the load event
  await assertAllCopy(page);
  const quotes = page.locator(".tm-slide__q");
  expect(await quotes.count()).toBe(11);
  for (let i = 0; i < 11; i++) await expect(quotes.nth(i)).toBeVisible();
  await ctx.close();
});

test("motion mode: no console errors, testimonials advance, hero slides reachable", async ({ page }) => {
  const errs: string[] = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !PREFETCH_PRELOAD.test(m.text())) errs.push(m.text()); });
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto("/");
  await page.locator(".tm").scrollIntoViewIfNeeded();
  const first = await page.locator(".tm-slide[data-active=true] .tm-slide__name").textContent();
  await page.getByRole("button", { name: "Next testimonial" }).click();
  await page.waitForTimeout(900);
  const second = await page.locator(".tm-slide[data-active=true] .tm-slide__name").textContent();
  expect(second).not.toBe(first);
  await page.getByRole("button", { name: "Previous testimonial" }).click();
  await page.waitForTimeout(900);
  expect(await page.locator(".tm-slide[data-active=true] .tm-slide__name").textContent()).toBe(first);
  await page.getByRole("button", { name: "Next image" }).click();
  await page.waitForTimeout(1000);
  expect(await page.locator(".hero-slide[data-active=true]").count()).toBe(1);
  expect(errs).toEqual([]);
});

test("hero headline is visible within 1s of load", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(1000);
  const box = await page.locator(".hero__h1 .hero-wi").last().boundingBox();
  const h1 = await page.locator(".hero__h1").boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(h1!.y + h1!.height + 4);
});

for (const w of [360, 390, 768, 1024, 1366, 1920]) {
  test(`no horizontal overflow at ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/");
    for (const y of [0, 600, 1500, 3000, 6000, 9000, 12000]) {
      await page.evaluate((yy) => window.scrollTo(0, yy), y);
      await page.waitForTimeout(80);
      const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(o).toBeLessThanOrEqual(0);
    }
  });
}

test("blog: one card, live excerpt rule, Read More from data", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".blog-card")).toHaveCount(1);
  await expect(page.locator(".blog-card__more")).toHaveText("Read More");
  const words = (await page.locator(".blog-card p").innerText()).trim().split(/\s+/).length;
  expect(words).toBeLessThanOrEqual(19);
});

test("work tiles: hover and focus change the computed crop after reveal", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/");
  const tile = page.locator(".work-t").nth(1);
  await tile.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1800);
  const crop = tile.locator(".work-t__crop");
  const img = tile.locator(".work-t__img");
  const clip = () => crop.evaluate((e) => getComputedStyle(e).clipPath);
  const tf = () => img.evaluate((e) => getComputedStyle(e).transform);
  const restClip = await clip();
  const restTf = await tf();
  await tile.locator("a").hover();
  await page.waitForTimeout(1200);
  expect(await clip()).not.toBe(restClip);
  expect(await tf()).not.toBe(restTf);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1200);
  expect(await clip()).toBe(restClip);
  await page.keyboard.press("Tab"); // ensure keyboard modality
  await tile.locator("a").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(1200);
  expect(await clip()).not.toBe(restClip);
});

test("CTA reached by Tab is visible, not hidden behind the cover", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/");
  await page.locator(".tm").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Next testimonial" }).focus();
  const cta = page.getByRole("link", { name: "Schedule a Call" }).last();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    if (await cta.evaluate((e) => e === document.activeElement)) break;
  }
  await expect(cta).toBeFocused();
  await page.waitForTimeout(300);
  const ok = await cta.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.y >= 0 && r.bottom <= innerHeight && !!hit && (hit === e || e.contains(hit));
  });
  expect(ok).toBe(true);
});

for (const [w, h] of [[1366, 768], [390, 844]] as const) {
  test(`testimonials: no void between attribution and controls at ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await page.locator(".tm").scrollIntoViewIfNeeded();
    for (let i = 0; i < 3; i++) {
      const gap = await page.evaluate(() => {
        const who = document.querySelector(".tm-slide[data-active=true] .tm-slide__who")!.getBoundingClientRect();
        const ctrl = document.querySelector(".tm__ctrl")!.getBoundingClientRect();
        return ctrl.top - who.bottom;
      });
      expect(gap).toBeLessThan(110);
      await page.getByRole("button", { name: "Next testimonial" }).click();
      await page.waitForTimeout(1000);
    }
  });
}

test("no JS: hero frame is not clipped", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/", { waitUntil: "domcontentloaded" }); // no-JS eagerly loads every image; don't gate on the load event
  expect(await page.locator(".hero__frame").evaluate((e) => getComputedStyle(e).clipPath)).toBe("none");
  await ctx.close();
});
