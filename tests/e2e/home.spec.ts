import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

type Leaf = { text: string; kind: "text" | "img" };

/** Every `text` leaf of home.json except SEO meta and the blog card (rendered from the DB, not static copy). */
function leaves(): Leaf[] {
  const home = JSON.parse(readFileSync("content/site/home.json", "utf8"));
  const out: Leaf[] = [];
  const skip = new Set(["seo", "sections", "blogCard", "blogHeading", "servicesHeading"]);
  const walk = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      if (typeof r.text === "string" && r.text.trim()) out.push({ text: r.text, kind: typeof r.path === "string" ? "img" : "text" });
      for (const v of Object.values(r)) walk(v);
    }
  };
  for (const [k, v] of Object.entries(home)) if (!skip.has(k)) walk(v);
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

test("reduced motion shows all content, no console errors", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) errs.push(m.text()); });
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
  await page.goto("/");
  await assertAllCopy(page);
  const quotes = page.locator(".tm-slide__q");
  expect(await quotes.count()).toBe(11);
  for (let i = 0; i < 11; i++) await expect(quotes.nth(i)).toBeVisible();
  await ctx.close();
});

test("motion mode: no console errors, testimonials advance, hero slides reachable", async ({ page }) => {
  const errs: string[] = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) errs.push(m.text()); });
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
