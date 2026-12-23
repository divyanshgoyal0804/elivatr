import { expect, test } from "@playwright/test";

/** Smooth scroll (Lenis) and route transitions: on the public site by default, and off wherever they could hurt. */
const ARTICLE = "/how-to-choose-the-right-social-media-marketing-agency-in-noida/";

/** Dispatch a cancelable wheel event on `sel` and report whether something (Lenis) took it over with preventDefault. */
const wheelTaken = (page: import("@playwright/test").Page, sel: string) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)!;
    const ev = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, sel);

test.describe("Lenis", () => {
  test("runs on the public site, driven by the GSAP ticker, scrolling the real window", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/lenis/);
    expect(await wheelTaken(page, "main")).toBe(true);
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300); // smoothed, but it moves the document itself
  });

  test("is off under prefers-reduced-motion (native scroll only)", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.waitForTimeout(400);
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
    expect(await wheelTaken(page, "main")).toBe(false);
    await ctx.close();
  });

  test("never runs on /admin", async ({ page }) => {
    await page.goto("/admin/login/");
    await page.waitForTimeout(500);
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
    expect(await wheelTaken(page, "body")).toBe(false);
  });

  test("does not take over the article reading area or form fields", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.waitForTimeout(400);
    await expect(page.locator("html")).toHaveClass(/lenis/); // running on the page…
    expect(await wheelTaken(page, ".doc p")).toBe(false); // …but not over the article body
    await page.goto("/contact/");
    await page.waitForTimeout(400);
    expect(await wheelTaken(page, "textarea")).toBe(false);
    const field = page.locator("textarea").first();
    await field.click();
    await page.keyboard.type("hello there");
    await expect(field).toHaveValue("hello there"); // typing is native
  });

  test("freezes while the menu is open and resumes after", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/about/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const y = await page.evaluate(() => window.scrollY);
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
    await page.keyboard.press("Escape");
    await page.mouse.wheel(0, 800);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y + 100);
  });
});

test.describe("route transitions", () => {
  test("a client navigation fades the new page in (short, opacity only); the first load does not", async ({ page }) => {
    await page.goto("/");
    expect(await page.locator("[data-route-enter]").count()).toBe(0); // landing page: no entrance, LCP untouched
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await page.waitForURL("**/about/");
    const el = page.locator("[data-route-enter]");
    await expect(el).toHaveCount(1);
    const anim = await el.evaluate((e) => { const s = getComputedStyle(e); return { name: s.animationName, dur: parseFloat(s.animationDuration) }; });
    expect(anim.name).toBe("route-in");
    expect(anim.dur).toBeLessThanOrEqual(0.4);
    await page.waitForTimeout(700);
    expect(await el.evaluate((e) => getComputedStyle(e).opacity)).toBe("1"); // settled, nothing left hidden
  });

  test("interruptible: a second navigation during the fade just replaces it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await page.getByRole("link", { name: "Contact", exact: true }).first().click();
    await page.waitForURL("**/contact/");
    await page.waitForTimeout(600);
    await expect(page.locator("[data-route-enter]")).toHaveCount(1);
    expect(await page.locator("[data-route-enter]").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  });

  test("none under reduced motion, and none without JS", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await page.waitForURL("**/about/");
    expect(await page.locator("main").evaluate((e) => getComputedStyle(e.parentElement!).animationName)).toBe("none");
    await ctx.close();
    const nj = await browser.newContext({ javaScriptEnabled: false });
    const p2 = await nj.newPage();
    await p2.goto("/about/", { waitUntil: "domcontentloaded" });
    expect(await p2.locator("main").evaluate((e) => getComputedStyle(e.parentElement!).animationName)).toBe("none");
    await nj.close();
  });
});
