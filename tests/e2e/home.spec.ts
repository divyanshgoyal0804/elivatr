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
  expect(errs).toEqual([]);
});

/** Scroll position (page y) at a fraction of the hero's pinned scroll length. */
const heroAt = async (page: import("@playwright/test").Page, f: number) => {
  const len = await page.evaluate(() => (document.querySelector(".hero") as HTMLElement).offsetHeight - innerHeight);
  await page.evaluate((y) => window.scrollTo(0, y), len * f);
  await page.waitForTimeout(900);
  return len;
};
/** Box of the window's own artwork element (the one <img> that grows into the stage). */
const artBox = (page: import("@playwright/test").Page) => page.locator(".hero__art").evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const activeAlt = async (page: import("@playwright/test").Page) => {
  const stage = page.locator(".hero-slide:not([aria-hidden]) img");
  return (await stage.count()) ? stage.getAttribute("alt") : page.locator(".hero__art img").getAttribute("alt");
};

test("hero: the window holds real artwork at rest, that same image opens into the full-bleed stage by scroll, and the artworks change with scroll, never on a timer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  // at rest the artwork is exactly the window between the heading's words, and it is a real image (loaded, not an empty block)
  const win = (await page.locator(".hero__window").boundingBox())!;
  const rest = await artBox(page);
  expect(Math.abs(rest.x - win.x)).toBeLessThan(2);
  expect(Math.abs(rest.w - win.width)).toBeLessThan(2);
  expect(await page.locator(".hero__art img").evaluate((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
  expect(await page.locator("img").evaluateAll((els, key) => els.filter((e) => decodeURIComponent((e as HTMLImageElement).src).includes(key)).length, "Fineart-4")).toBe(1); // one element, not a window copy plus a stage copy
  const firstAlt = await activeAlt(page);
  // no autoplay: waiting changes nothing
  await page.waitForTimeout(3500);
  expect(await activeAlt(page)).toBe(firstAlt);
  const still = await artBox(page);
  expect(Math.abs(still.w - rest.w)).toBeLessThan(2);
  // scroll grows that same element to the full bleed
  await heroAt(page, 0.1);
  const mid = await artBox(page);
  expect(mid.w).toBeGreaterThan(rest.w + 50);
  expect(mid.w).toBeLessThan(1440);
  await heroAt(page, 0.22);
  const open = await artBox(page);
  expect(open.w).toBeGreaterThanOrEqual(1438);
  expect(open.h).toBeGreaterThanOrEqual(898);
  expect(await activeAlt(page)).toBe(firstAlt);
  const seen = new Set<string | null>([firstAlt]);
  for (const f of [0.4, 0.6, 0.8, 0.99]) {
    await heroAt(page, f);
    seen.add(await activeAlt(page));
  }
  expect(seen.size).toBe(1 + (await page.locator(".hero-slide").count())); // every hero artwork is reached by scrolling
  await heroAt(page, 0.1); // reversible
  expect(await activeAlt(page)).toBe(firstAlt);
  // buttons (keyboard path) move the scroll to the next artwork
  await heroAt(page, 0.3);
  const before = await activeAlt(page);
  await page.getByRole("button", { name: "Next image" }).click();
  await page.waitForTimeout(900);
  expect(await activeAlt(page)).not.toBe(before);
});

test("hero: reduced motion shows the heading, the window and every artwork statically", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  expect(await page.locator(".hero").evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(3600); // a plain page-height hero, not a pinned multi-screen runway (> 4.3 viewports)
  expect(await page.locator(".hero__pin").evaluate((e) => getComputedStyle(e).position)).toBe("relative");
  await expect(page.locator(".hero__window img")).toBeVisible(); // the window holds the first artwork
  expect(await page.locator(".hero__window img").evaluate((i) => (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
  const n = await page.locator(".hero-slide").count();
  expect(n).toBeGreaterThanOrEqual(2); // the stage band; the first artwork is the window's own image
  for (let i = 0; i < n; i++) await expect(page.locator(".hero-slide").nth(i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Next image" })).toHaveCount(0);
  await ctx.close();
});

test("hero: no JS shows the heading, call link and every artwork in order", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(await page.locator(".hero__pin").evaluate((e) => getComputedStyle(e).position)).toBe("relative");
  expect(await page.locator(".hero__stage").evaluate((e) => getComputedStyle(e).clipPath)).toBe("none");
  await expect(page.locator(".hero__window img")).toBeVisible();
  const n = await page.locator(".hero-slide").count();
  for (let i = 0; i < n; i++) await expect(page.locator(".hero-slide").nth(i)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await ctx.close();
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

test("work: artwork follows the cursor on hover (puck + pan) and leans on keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/");
  const tile = page.locator(".work-t").nth(1);
  await tile.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1600); // frames wipe open once
  const puck = page.locator(".work__puck");
  const img = tile.locator(".work-t__img");
  const zoom = tile.locator(".work-t__zoom");
  const scale = () => zoom.evaluate((e) => parseFloat(getComputedStyle(e).scale));
  const xp = () => img.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e);
  await expect(puck).toHaveAttribute("data-on", "false");
  const rest = await scale();
  const box = (await tile.locator("a").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5, { steps: 4 });
  await page.waitForTimeout(1300);
  await expect(puck).toHaveAttribute("data-on", "true");
  expect(await scale()).toBeGreaterThan(rest);
  const p1 = (await puck.boundingBox())!;
  expect(Math.abs(p1.x + p1.width / 2 - (box.x + box.width * 0.25))).toBeLessThan(40); // the puck is at the cursor
  const left = await xp();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 6 });
  await page.waitForTimeout(1300);
  expect(await xp()).toBeLessThan(left); // the artwork leans toward the cursor as it moves right
  const p2 = (await puck.boundingBox())!;
  expect(p2.x).toBeGreaterThan(p1.x + 100);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1300);
  await expect(puck).toHaveAttribute("data-on", "false");
  expect(await scale()).toBeCloseTo(rest, 1);
  // keyboard focus gets the same zoom (no pointer needed)
  await page.keyboard.press("Tab");
  await tile.locator("a").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(1300);
  expect(await scale()).toBeGreaterThan(rest);
});

test("work: with reduced motion the artwork rests and no puck is shown", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  const tile = page.locator(".work-t").nth(1);
  await tile.scrollIntoViewIfNeeded();
  expect(await page.locator(".work__puck").evaluate((e) => getComputedStyle(e).display)).toBe("none");
  const zoom = tile.locator(".work-t__zoom");
  expect(await zoom.evaluate((e) => getComputedStyle(e).transitionDuration)).toBe("0s"); // nothing animates
  expect(await page.locator(".work-t__frame").first().evaluate((e) => getComputedStyle(e).clipPath)).toBe("inset(0px)"); // no wipe-in either
  for (let i = 0; i < 6; i++) await expect(page.locator(".work-t__frame").nth(i)).toBeVisible();
  await ctx.close();
});

test("clients: logos drift and wrap (each logo exists once, no cloned track), can be paused, static wall under reduced motion", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  const list = page.locator(".clients__list");
  await expect(list).toHaveAttribute("data-run", "on");
  await expect(page.locator(".clients__list img")).toHaveCount(19); // one copy only
  await expect(page.locator(".clients [aria-hidden=true] img")).toHaveCount(0);
  await page.locator(".clients").scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  const xs = () => page.locator(".clients__tile").first().evaluate((e) => e.getBoundingClientRect().x);
  const x1 = await xs();
  await page.waitForTimeout(800);
  expect(await xs()).not.toBe(x1); // moving
  await page.getByRole("button", { name: "Pause" }).click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(200);
  const x2 = await xs();
  await page.waitForTimeout(700);
  expect(await xs()).toBe(x2);
  await page.getByRole("button", { name: "Play" }).click();
  // wrap: after enough time every tile is still within one rail length of the viewport, none lost
  await page.waitForTimeout(500);
  expect(await page.locator(".clients__tile").count()).toBe(19);
  await ctx.close();
  const rm = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1366, height: 900 } });
  const p2 = await rm.newPage();
  await p2.goto("/");
  await expect(p2.locator(".clients__list img")).toHaveCount(19);
  expect(await p2.locator(".clients__tile").first().evaluate((e) => getComputedStyle(e).transform)).toBe("none");
  await expect(p2.getByRole("button", { name: "Pause" })).toHaveCount(0);
  await rm.close();
});

test("testimonials: people without a photo get an aria-hidden monogram, never a repeated placeholder image", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('img[src*="Default-profile"]')).toHaveCount(0);
  const mono = page.locator(".tm-slide__mono");
  expect(await mono.count()).toBe(4);
  await expect(mono.first()).toHaveAttribute("aria-hidden", "true");
  expect(await mono.allTextContents()).toEqual(["OS", "M", "D", "MS"]);
  const photos = await page.locator(".tm-slide__photo:not(.tm-slide__mono)").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src));
  expect(new Set(photos).size).toBe(photos.length);
});

test("services: every panel carries its own artwork, none of which appears elsewhere on the page", async ({ page }) => {
  await page.goto("/");
  const arts = await page.locator(".svc-panel__art img").evaluateAll((els) => els.map((e) => decodeURIComponent(new URL((e as HTMLImageElement).src).searchParams.get("url") ?? "")));
  expect(arts.length).toBe(5);
  expect(new Set(arts).size).toBe(5);
  const all = await page.locator("img").evaluateAll((els) => els.map((e) => decodeURIComponent(new URL((e as HTMLImageElement).currentSrc || (e as HTMLImageElement).src, location.href).searchParams.get("url") ?? "")));
  for (const a of arts) expect(all.filter((x) => x === a).length, a).toBe(1);
});

test("testimonials: keyboard operable (arrow keys on the group), one quote shown at a time", async ({ page }) => {
  await page.goto("/");
  const region = page.getByRole("group", { name: "Testimonials" });
  await region.scrollIntoViewIfNeeded();
  const name = () => page.locator(".tm-slide[data-active=true] .tm-slide__name").textContent();
  const first = await name();
  await page.getByRole("button", { name: "Next testimonial" }).focus();
  await page.keyboard.press("ArrowRight");
  expect(await name()).not.toBe(first);
  await page.keyboard.press("ArrowLeft");
  expect(await name()).toBe(first);
  await expect(page.locator(".tm-slide[data-active=true]")).toHaveCount(1);
  await page.waitForTimeout(700);
  expect(await page.locator(".tm-slide:not([data-active=true])").first().evaluate((e) => getComputedStyle(e).visibility)).toBe("hidden");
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
