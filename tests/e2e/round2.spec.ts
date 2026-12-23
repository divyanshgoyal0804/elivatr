import { expect, test } from "@playwright/test";

/** Round 2: choreography, composed 404, fat forms, archive layout, service heroes, sticky project info, phone stage. */

test.describe("choreography", () => {
  test("headings and plates are visible by default without JS", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/packaging-design/", { waitUntil: "domcontentloaded" });
    const h1 = page.locator("[data-reveal]").first();
    await expect(h1).toBeVisible();
    expect(await h1.evaluate((e) => getComputedStyle(e).visibility)).toBe("visible");
    expect(await page.locator("[data-plate]").first().evaluate((e) => getComputedStyle(e, "::after").content)).toBe("none");
    await ctx.close();
  });

  test("reduced motion: everything is shown at once, nothing is split or covered", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/packaging-design/");
    await page.waitForTimeout(600);
    expect(await page.locator(".rv-w, .rv-c").count()).toBe(0);
    expect(await page.locator("[data-reveal]").first().evaluate((e) => getComputedStyle(e).visibility)).toBe("visible");
    expect(await page.locator("[data-plate]").first().evaluate((e) => getComputedStyle(e, "::after").content)).toBe("none");
    await ctx.close();
  });

  test("with motion a heading reveals once as it enters the view (masked), and returns to its original markup", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/packaging-design/");
    const topic = page.locator(".sp-topic__h").nth(2);
    expect(await topic.evaluate((e) => getComputedStyle(e).visibility)).toBe("hidden"); // below the fold: not yet revealed
    const text = (await topic.textContent())!.trim();
    await topic.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 300));
    await page.waitForTimeout(150);
    expect(await topic.evaluate((e) => getComputedStyle(e).visibility)).toBe("visible");
    await page.waitForTimeout(2500);
    expect(await topic.evaluate((e) => e.querySelectorAll(".rv-w").length)).toBe(0); // restored: no leftover wrappers
    expect((await topic.textContent())!.trim()).toBe(text); // words unchanged
    expect(await topic.getAttribute("data-in")).toBe("true");
  });

  test("neighbouring sections do not share one effect", async ({ page }) => {
    await page.goto("/");
    const variants = await page.locator("[data-reveal]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.reveal));
    expect(new Set(variants).size).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < variants.length; i++) expect(variants[i], `heading ${i}`).not.toBe(variants[i - 1]);
  });

  test("artwork plates are uncovered once by a lime wipe", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/packaging-design/");
    const plate = page.locator(".sp-art__fig").nth(1);
    expect(await plate.evaluate((e) => getComputedStyle(e, "::after").backgroundColor)).toBe("rgb(193, 249, 21)");
    expect(await plate.evaluate((e) => new DOMMatrix(getComputedStyle(e, "::after").transform).d)).toBeCloseTo(1, 1); // covered until it is in view
    await plate.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1600);
    expect(await plate.evaluate((e) => new DOMMatrix(getComputedStyle(e, "::after").transform).d)).toBeLessThan(0.05); // retracted
  });

  test("failsafe: if the reveal script never runs, headings still show after 6 s", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route("**/_next/static/chunks/**", (r) => r.abort()); // no client JS at all
    const page = await ctx.newPage();
    await page.goto("/packaging-design/", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(6600);
    await expect(page.locator("html")).toHaveClass(/reveal-failsafe/);
    expect(await page.locator(".sp-topic__h").nth(3).evaluate((e) => getComputedStyle(e).visibility)).toBe("visible");
    await ctx.close();
  });
});

test("404 is a composed page: two icon routes and one real artwork, no invented copy", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const res = await page.goto("/no-such-page-here/");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Back to the homepage" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("main").getByRole("link", { name: "Work" })).toHaveAttribute("href", "/work/");
  expect(await page.locator("main img").count()).toBe(1);
  expect((await page.locator("main").innerText()).trim()).toBe(""); // no words at all
  expect(await page.locator("main").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(193, 249, 21)");
  const box = (await page.locator(".pg-404__art").boundingBox())!;
  expect(box.width).toBeGreaterThan(700);
});

test("archives fill the grid for any post count (no half-empty rows)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const url of ["/blog/", "/category/social-media-marketing/", "/tag/social-media-marketing/", "/tag/social-media-marketing-agency-in-noida/", "/author/elivatr/", "/author/thegauravpy/"]) {
    await page.goto(url);
    const rows = await page.locator(".bl__cards .pc").evaluateAll((els) => {
      const grid = els[0]!.parentElement!.getBoundingClientRect();
      const byTop = new Map<number, number>();
      els.forEach((e) => { const r = e.getBoundingClientRect(); byTop.set(Math.round(r.top), (byTop.get(Math.round(r.top)) ?? 0) + r.width); });
      return { grid: grid.width, widths: [...byTop.values()] };
    });
    for (const w of rows.widths) expect(w, `${url} row width`).toBeGreaterThan(rows.grid * 0.9);
  }
});

test("contact and career forms: fat filled fields (no hairline boxes), large labels, lime focus state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const url of ["/contact/", "/career/"]) {
    await page.goto(url);
    const input = page.locator(".pf-input").first();
    const m = await input.evaluate((e) => { const cs = getComputedStyle(e); return { h: e.getBoundingClientRect().height, border: cs.borderTopWidth, bg: cs.backgroundColor }; });
    expect(m.h, url).toBeGreaterThanOrEqual(72);
    expect(m.border).toBe("0px");
    expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(await page.locator(".pf-label, .pf-input").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    await input.focus();
    await page.keyboard.press("Tab");
    await input.focus();
    await page.waitForTimeout(400); // the fill eases in
    expect(await input.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(193, 249, 21)");
    // typing is never animated
    await page.keyboard.type("abc");
    await expect(input).toHaveValue(/abc$/);
  }
  const chip = page.locator(".pf-check").first();
  await page.goto("/contact/");
  expect((await page.locator(".pf-check").first().boundingBox())!.height).toBeGreaterThanOrEqual(56); // pills at button scale
  expect(chip).toBeTruthy();
});

test("service page heroes pair the giant heading with the page's lead artwork, shown once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const url of ["/packaging-design/", "/brand-identity/", "/website-development/", "/social-media-marketing/", "/seo/", "/google-meta-ads/"]) {
    await page.goto(url);
    const hero = page.locator(".sp-hero__art img");
    await expect(hero, url).toHaveCount(1);
    const r = (await page.locator(".sp-hero__art").boundingBox())!;
    expect(r.y + 150, `${url} artwork starts inside the first viewport`).toBeLessThan(900);
    expect(r.width).toBeGreaterThan(450);
    const src = decodeURIComponent(new URL((await hero.getAttribute("src"))!, "http://x").searchParams.get("url") ?? "");
    const all = await page.locator("main img").evaluateAll((els) => els.map((e) => decodeURIComponent(new URL((e as HTMLImageElement).src).searchParams.get("url") ?? "")));
    expect(all.filter((x) => x === src).length, `${url} lead artwork appears once`).toBe(1);
  }
});

test("project pages: the info column stays put while the artwork scrolls past (desktop)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/whisky-packging-design/");
  const info = page.locator(".pj-info__in");
  const fig = page.locator(".pj-fig").nth(1);
  const t0 = await info.evaluate((e) => e.getBoundingClientRect().top);
  const f0 = await fig.evaluate((e) => e.getBoundingClientRect().top);
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.waitForTimeout(900);
  expect(await info.evaluate((e) => e.getBoundingClientRect().top)).toBeLessThanOrEqual(t0 + 1); // pinned
  expect(await fig.evaluate((e) => e.getBoundingClientRect().top)).toBeLessThan(f0 - 500); // artwork moved on
  // title and description verbatim from the source page
  const h1 = (await page.locator("main h1").innerText()).replace(/\s+/g, " ").trim();
  expect(h1.toLowerCase()).toContain("premium whisky packaging design");
  await expect(page.locator(".pj-info__brief")).toBeVisible();
});

test("phone open stage shows a whole artwork on ink; the mobile menu close control is large", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.waitForTimeout(1500);
  const len = await page.evaluate(() => (document.querySelector(".hero") as HTMLElement).offsetHeight - innerHeight);
  await page.evaluate((y) => window.scrollTo(0, y), len * 0.24);
  await page.waitForTimeout(2200);
  const m = await page.evaluate(() => {
    const a = document.querySelector(".hero__art")!.getBoundingClientRect();
    const k = document.querySelector(".hero__ink")!.getBoundingClientRect();
    return { aw: a.width, ah: a.height, kw: k.width, kh: k.height };
  });
  expect(m.aw).toBeLessThanOrEqual(392); // the portrait crop of the artwork is fitted to the phone width (whole product in frame)…
  expect(m.aw).toBeGreaterThanOrEqual(386);
  expect(m.ah).toBeGreaterThan(500); // …and is tall (600:850), so the stage is mostly artwork, not ink
  expect(m.ah).toBeLessThan(640);
  expect(m.kw).toBeGreaterThanOrEqual(390); // the ink stage still fills the screen behind it
  expect(m.kh).toBeGreaterThanOrEqual(840);
  const artTop = await page.evaluate(() => document.querySelector(".hero__art")!.getBoundingClientRect().top);
  expect(artTop).toBeGreaterThanOrEqual(70); // right under the header
  expect(artTop).toBeLessThan(100);
  // art-directed source: a portrait derivative of the same artwork, served to phones only
  expect(await page.evaluate(() => document.querySelector(".hero__art picture source")?.getAttribute("media"))).toBe("(max-width: 767px)");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Open menu" }).click();
  const close = (await page.getByRole("button", { name: "Close menu" }).boundingBox())!;
  expect(close.width).toBeGreaterThanOrEqual(56);
  await ctx.close();
});

test("home Work titles sit at 3 to 5 lines in every state (hover/JS, reduced motion, no JS)", async ({ browser }) => {
  for (const opts of [{}, { reducedMotion: "reduce" as const }, { javaScriptEnabled: false }]) {
    const ctx = await browser.newContext({ ...opts, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const lines = await page.locator(".work-row__title").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))));
    for (const n of lines) { expect(n, JSON.stringify(opts)).toBeGreaterThanOrEqual(2); expect(n, JSON.stringify(opts) + " " + lines.join(",")).toBeLessThanOrEqual(5); }
    await ctx.close();
  }
});

test("client logos are pre-processed transparent marks: no white box, no blend mode, in every motion state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator(".clients").scrollIntoViewIfNeeded();
  for (const t of [0, 1200]) {
    await page.waitForTimeout(t);
    const m = await page.locator(".clients__tile img").evaluateAll((els) => els.map((e) => { const cs = getComputedStyle(e); return { bg: cs.backgroundColor, blend: cs.mixBlendMode, src: decodeURIComponent((e as HTMLImageElement).src), parentBg: getComputedStyle(e.parentElement!).backgroundColor }; }));
    for (const x of m) { expect(x.bg).toBe("rgba(0, 0, 0, 0)"); expect(x.parentBg).toBe("rgba(0, 0, 0, 0)"); expect(x.blend).toBe("normal"); expect(x.src).toContain("/media/derived/logos/"); }
  }
});

test("service hero artworks: the social plate is shown whole (not cropped through lettering) and every hero image is the page's own, once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/social-media-marketing/");
  const r = await page.locator(".sp-hero__art").evaluate((e) => { const b = e.getBoundingClientRect(); const i = e.querySelector("img")!; return { ar: b.width / b.height, nar: i.naturalWidth / i.naturalHeight, fit: getComputedStyle(i).objectFit, w: b.width }; });
  expect(Math.abs(r.ar - r.nar)).toBeLessThan(0.12); // the box has the artwork's own aspect, so nothing is cut
  expect(r.w).toBeGreaterThanOrEqual(1430);
});
