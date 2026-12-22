import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const home = JSON.parse(readFileSync("content/site/home.json", "utf8")) as {
  servicesSequence: { number: { text: string }; title: { text: string }; text: { text: string }; href: string }[];
};
const PANELS = home.servicesSequence;

async function ready(page: Page) {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}
const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(250);
};
const pinRange = (page: Page) =>
  page.evaluate(() => {
    const sp = document.querySelector(".pin-spacer") as HTMLElement;
    const top = sp.getBoundingClientRect().top + window.scrollY;
    const hh = (document.querySelector(".site-header") as HTMLElement).offsetHeight;
    return { start: top - hh, len: sp.offsetHeight - (document.querySelector(".svc__stage") as HTMLElement).offsetHeight };
  });

async function expectContentMatchesData(page: Page) {
  const cards = page.locator(".svc-panel");
  await expect(cards).toHaveCount(PANELS.length);
  for (const [i, p] of PANELS.entries()) {
    const c = cards.nth(i);
    await expect(c.locator(".svc-panel__num")).toHaveText(p.number.text);
    await expect(c.locator(".svc-panel__title")).toHaveText(p.title.text);
    await expect(c.locator(".svc-panel__text")).toHaveText(p.text.text);
    await expect(c.locator("a")).toHaveAttribute("href", p.href);
  }
}

test.describe("reduced motion", () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  test("all panels visible in order, no pin", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    for (let i = 0; i < PANELS.length; i++) await expect(page.locator(".svc-panel").nth(i)).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Services" })).toBeVisible();
    const h = await page.evaluate(() => document.querySelector("#services")!.getBoundingClientRect().height);
    expect(h).toBeLessThan(3500); // no long blank scroll
  });
});

test.describe("desktop 1440x900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("pinned sequence, reversible, content matches data", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator("#services")).toHaveAttribute("data-enhanced", "desktop").catch(async () => {
      await expect(page.locator(".svc__root")).toHaveAttribute("data-enhanced", "desktop");
    });
    await expect(page.locator(".pin-spacer")).toHaveCount(1);
    const { start, len } = await pinRange(page);
    expect(len).toBeGreaterThan(2500);
    const tr = () => page.locator(".svc__track").evaluate((e) => getComputedStyle(e).transform);
    await scrollTo(page, start);
    const initial = await tr();
    await scrollTo(page, start + len * 0.5);
    const visible = await page.locator(".svc-panel").evaluateAll((els) =>
      els.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.right > 40 && r.left < window.innerWidth - 40;
      }).length,
    );
    expect(visible).toBeGreaterThanOrEqual(2);
    expect(await tr()).not.toBe(initial);
    await scrollTo(page, start + len);
    await scrollTo(page, start + len + 600);
    await scrollTo(page, 0);
    await page.waitForTimeout(600);
    expect(await tr()).toBe(initial);
    const cardScales = await page.locator(".svc-panel__card").evaluateAll((els) => els.map((e) => getComputedStyle(e).transform));
    expect(cardScales.every((s) => s === "none" || s === "matrix(1, 0, 0, 1, 0, 0)")).toBe(true);
    // the pin releases as the last panel clears: only its trailing edge (≤ 20% of the viewport) is still on screen…
    await scrollTo(page, start + len);
    const last = await page.locator(".svc-panel").last().evaluate((e) => e.getBoundingClientRect().right);
    expect(last).toBeGreaterThan(40);
    expect(last).toBeLessThanOrEqual(1440 * 0.2 + 2);
    // …and it is gone once the stage has scrolled a further viewport
    await scrollTo(page, start + len + 900);
    expect(await page.locator(".svc-panel").last().evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThan(0);
  });

  test("no pinned frame is ever empty: letters or a panel are on stage at every progress, forwards and in reverse", async ({ page }) => {
    await ready(page);
    const { start, len } = await pinRange(page);
    const probe = () =>
      page.evaluate(() => {
        const stage = document.querySelector(".svc__stage")!.getBoundingClientRect();
        const vw = window.innerWidth;
        const panel = [...document.querySelectorAll(".svc-panel__card")].some((e) => {
          const r = e.getBoundingClientRect();
          return r.right > 24 && r.left < vw - 24 && r.bottom > stage.top && r.top < stage.bottom;
        });
        const letters = [...document.querySelectorAll(".svc__layer--outline .svc__char")].some((e) => {
          const r = e.getBoundingClientRect();
          return r.bottom > stage.top + 8 && r.top < stage.bottom && r.right > 0 && r.left < vw;
        });
        return { panel, letters };
      });
    const ps = Array.from({ length: 41 }, (_, i) => i / 40);
    for (const p of [...ps, ...[...ps].reverse()]) {
      await scrollTo(page, start + p * len);
      await page.waitForTimeout(60);
      const v = await probe();
      expect(v.panel || v.letters, `progress ${p}`).toBe(true);
    }
  });

  test("apparent size follows scroll velocity and settles to 1 at rest", async ({ page }) => {
    await ready(page);
    const sc = () => page.locator(".svc-panel__card").first().evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
    let min = 1;
    for (let i = 0; i < 40; i++) {
      // 120 px per step: even at a loaded machine's ~100 ms/step the velocity (>1000 px/s) stays well past the 0.97 threshold
      await page.evaluate((y) => window.scrollTo(0, y), i * 120);
      await page.waitForTimeout(16);
      min = Math.min(min, await sc());
    }
    expect(min).toBeLessThan(0.97);
    expect(min).toBeGreaterThanOrEqual(0.9);
    await page.waitForTimeout(1000);
    expect(await sc()).toBeCloseTo(1, 2);
  });

  test("route away and back keeps exactly one pin spacer", async ({ page }) => {
    await ready(page);
    await expect(page.locator(".pin-spacer")).toHaveCount(1);
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await page.waitForURL("**/about/");
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    await page.goBack();
    await page.waitForURL(/\/$/);
    await page.waitForTimeout(600);
    await expect(page.locator(".pin-spacer")).toHaveCount(1);
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await page.waitForURL("**/about/");
    await page.getByRole("link", { name: "Elivatr" }).first().click();
    await page.waitForTimeout(600);
    await expect(page.locator(".pin-spacer")).toHaveCount(1);
  });

  test("tabbing through panel links never lands offscreen", async ({ page }) => {
    await ready(page);
    const links = page.locator(".svc-panel__link");
    await links.first().focus();
    for (let i = 0; i < PANELS.length; i++) {
      await page.waitForTimeout(350);
      const box = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        const li = a.closest(".svc-panel")!.getBoundingClientRect();
        return { cls: a.className, l: li.left, r: li.right, t: li.top, b: li.bottom, w: innerWidth, h: innerHeight };
      });
      expect(box.cls).toContain("svc-panel__link");
      expect(box.l).toBeGreaterThanOrEqual(-1);
      expect(box.r).toBeLessThanOrEqual(box.w + 1);
      expect(box.t).toBeGreaterThanOrEqual(0);
      expect(box.b).toBeLessThanOrEqual(box.h + 1);
      if (i < PANELS.length - 1) await page.keyboard.press("Tab");
    }
  });
});

test.describe("short viewport", () => {
  test.use({ viewport: { width: 1366, height: 600 } });
  test("falls back to the plain list", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    await expect(page.locator(".svc__track")).toHaveCSS("position", "static");
  });
});

test.describe("phone 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("phone variant without horizontal overflow", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".svc__root")).toHaveAttribute("data-enhanced", "phone");
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    for (const y of [0, 600, 1500, 2600]) {
      await scrollTo(page, y);
      const o = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
      expect(o.s).toBe(o.c);
    }
    // copy never cropped: every panel sits inside the viewport width
    const bad = await page.locator(".svc-panel").evaluateAll((els) =>
      els.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.left < 0 || r.right > window.innerWidth;
      }).length,
    );
    expect(bad).toBe(0);
  });
});

test.describe("no javascript", () => {
  test.use({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  test("all content readable", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" }); // no-JS eagerly loads every image; don't gate on the load event
    await expectContentMatchesData(page);
    for (let i = 0; i < PANELS.length; i++) {
      const r = await page.locator(".svc-panel").nth(i).boundingBox();
      expect(r).not.toBeNull();
      expect(r!.x).toBeGreaterThanOrEqual(0);
      expect(r!.x + r!.width).toBeLessThanOrEqual(1440);
    }
    await expect(page.getByRole("heading", { level: 2, name: "Services" })).toBeVisible();
  });
});
