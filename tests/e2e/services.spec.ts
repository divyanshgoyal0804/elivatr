import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const home = JSON.parse(readFileSync("content/site/home.json", "utf8")) as {
  servicesSequence: { number: { text: string }; title: { text: string }; text: { text: string }; href: string }[];
};
const PANELS = home.servicesSequence;

/**
 * Services is a scroll stack: a heading panel plus one full-viewport panel per service (lime and ink), each sliding
 * over the previous one with CSS `position: sticky`. GSAP adds depth (the covered panel recedes) and sets
 * `data-enhanced="stack"` while the stack is live. Reduced motion, short windows and no JS fall back to a plain
 * vertical list of the same panels, in reading order.
 */
async function ready(page: Page) {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}
const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(250);
};
/** Page-absolute top of the stack and the height of one panel. */
const stackBox = (page: Page) =>
  page.evaluate(() => {
    // the heading block is ordinary flow; the stack starts at the first panel (read before any scroll, while it is not yet stuck)
    const first = document.querySelector(".svc-panel") as HTMLElement;
    return { top: first.getBoundingClientRect().top + window.scrollY - (document.documentElement.scrollTop ? 0 : 0), panel: first.offsetHeight, vh: window.innerHeight };
  });
const position = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).position);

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
  test("all panels visible in reading order, nothing sticks or overlaps", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".svc__root")).not.toHaveAttribute("data-enhanced", /.*/);
    expect(await position(page, ".svc-panel")).not.toBe("sticky");
    expect(await position(page, ".svc-head")).not.toBe("sticky");
    await expect(page.getByRole("heading", { level: 2, name: "Services" })).toBeVisible();
    const tops = await page.locator(".svc-head, .svc-panel").evaluateAll((els) => els.map((e) => ({ t: e.getBoundingClientRect().top, b: e.getBoundingClientRect().bottom })));
    for (let i = 1; i < tops.length; i++) expect(tops[i]!.t).toBeGreaterThanOrEqual(tops[i - 1]!.b - 1); // stacked, none over another
    for (let i = 0; i < PANELS.length; i++) await expect(page.locator(".svc-panel").nth(i)).toBeVisible();
  });
});

test.describe("desktop 1440x900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("pinned stack: each panel takes the viewport in turn and covers the one before, reversible", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".svc__root")).toHaveAttribute("data-enhanced", "stack");
    expect(await position(page, ".svc-panel")).toBe("sticky");
    const { top, panel, vh } = await stackBox(page);
    expect(panel).toBe(vh); // each panel is exactly one viewport tall
    const covering = () => page.evaluate(() => {
      // which panel is on top at the centre of the viewport
      const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      const p = el?.closest(".svc-panel");
      return p ? [...document.querySelectorAll(".svc-panel")].indexOf(p) : -1;
    });
    const forward: number[] = [];
    for (let i = 0; i < PANELS.length; i++) {
      await scrollTo(page, top + i * panel);
      forward.push(await covering());
    }
    expect(forward).toEqual([0, 1, 2, 3, 4]); // every panel becomes the visible one, in order
    // mid-slide: the next panel is partly over the current one
    await scrollTo(page, top + 0.5 * panel);
    const rects = await page.locator(".svc-panel").nth(0).evaluate((e) => e.getBoundingClientRect().top);
    expect(rects).toBeLessThanOrEqual(1); // panel 01 has stuck at the top…
    const next = await page.locator(".svc-panel").nth(1).evaluate((e) => e.getBoundingClientRect().top);
    expect(next).toBeGreaterThan(100); // …while 02 is still sliding up over it
    expect(next).toBeLessThan(vh - 100);
    // reverse
    const back: number[] = [];
    for (let i = PANELS.length - 1; i >= 0; i--) {
      await scrollTo(page, top + i * panel);
      back.push(await covering());
    }
    expect(back).toEqual([4, 3, 2, 1, 0]);
    // after the last panel the stack scrolls away normally
    await scrollTo(page, top + PANELS.length * panel + 400);
    expect(await page.locator(".svc-panel").last().evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThan(vh);
  });

  test("the covered panel recedes while the next one rises (depth is scroll-driven, not timed)", async ({ page }) => {
    await ready(page);
    const { top, panel } = await stackBox(page);
    const scale = () => page.locator(".svc-panel").first().locator(".svc__in").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
    await scrollTo(page, top);
    const rest = await scale();
    await scrollTo(page, top + 0.9 * panel);
    expect(await scale()).toBeLessThan(rest - 0.03);
    await scrollTo(page, top);
    await page.waitForTimeout(300);
    expect(await scale()).toBeCloseTo(rest, 2);
  });

  test("route away and back leaves the stack working", async ({ page }) => {
    await ready(page);
    await expect(page.locator(".svc__root")).toHaveAttribute("data-enhanced", "stack");
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await page.waitForURL("**/about/");
    await page.goBack();
    await page.waitForURL(/\/$/);
    await page.waitForTimeout(700);
    await expect(page.locator(".svc__root")).toHaveAttribute("data-enhanced", "stack");
    expect(await position(page, ".svc-panel")).toBe("sticky");
  });

  test("keyboard: tabbing forwards and Shift+Tab backwards through the panel links keeps focus visible, never under a later panel", async ({ page }) => {
    await ready(page);
    const links = page.locator(".svc-panel__link");
    const visibleFocus = async (label: string) => {
      await page.waitForTimeout(250);
      const ok = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        const r = a.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { cls: a.className, on: !!hit && a.contains(hit), inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
      });
      expect(ok.cls, label).toContain("svc-panel__link");
      expect(ok.on, `${label}: not covered`).toBe(true);
      expect(ok.inside, `${label}: inside the viewport`).toBe(true);
    };
    await links.first().focus();
    await visibleFocus("link 1");
    for (let i = 1; i < PANELS.length; i++) {
      await page.keyboard.press("Tab");
      await visibleFocus(`forward ${i + 1}`);
    }
    for (let i = PANELS.length - 2; i >= 0; i--) {
      await page.keyboard.press("Shift+Tab");
      await visibleFocus(`back ${i + 1}`);
    }
  });
});

test.describe("panel content clears the sticky header and stays inside its panel at every size", () => {
  for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [390, 844], [1366, 640]] as const) {
    test(`${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await ready(page);
      const { top, panel } = await stackBox(page);
      const hh = await page.locator(".site-header").evaluate((e) => e.getBoundingClientRect().bottom);
      for (let i = 0; i < PANELS.length; i++) {
        await scrollTo(page, top + i * panel);
        const r = await page.evaluate((k) => {
          const el = document.querySelectorAll(".svc-panel")[k] as HTMLElement;
          const pr = el.getBoundingClientRect();
          const parts = [...el.querySelectorAll(".svc-panel__num, .svc-panel__title, .svc-panel__text")].map((c) => c.getBoundingClientRect());
          return { pt: pr.top, pb: pr.bottom, minTop: Math.min(...parts.map((c) => c.top)), maxBottom: Math.max(...parts.map((c) => c.bottom)), vh: innerHeight };
        }, i);
        if (await page.locator(".svc__root[data-enhanced]").count()) expect(r.minTop, `panel ${i} content top vs header`).toBeGreaterThanOrEqual(hh - 1);
        expect(r.maxBottom, `panel ${i} content bottom`).toBeLessThanOrEqual(r.pb + 1);
      }
    });
  }
});

test.describe("short viewport", () => {
  test.use({ viewport: { width: 1366, height: 600 } });
  test("falls back to the plain list: nothing sticks, no stack", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".svc__root")).not.toHaveAttribute("data-enhanced", /.*/);
    expect(await position(page, ".svc-panel")).not.toBe("sticky");
  });
});

test.describe("phone 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("the stack works on a phone without horizontal overflow or cropped copy", async ({ page }) => {
    await ready(page);
    await expectContentMatchesData(page);
    await expect(page.locator(".svc__root")).toHaveAttribute("data-enhanced", "stack");
    const { top, panel } = await stackBox(page);
    for (const y of [0, 1.5, 3, 4.5, 5.5].map((k) => top + k * panel)) {
      await scrollTo(page, y);
      const o = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
      expect(o.s).toBe(o.c);
    }
    const bad = await page.locator(".svc-panel").evaluateAll((els) =>
      els.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.left < 0 || r.right > window.innerWidth;
      }).length,
    );
    expect(bad).toBe(0);
    // every title and text sits inside its own panel (copy is never cropped by the stack)
    const cropped = await page.locator(".svc-panel").evaluateAll((els) =>
      els.filter((p) => {
        const pr = p.getBoundingClientRect();
        return [...p.querySelectorAll(".svc-panel__title, .svc-panel__text, .svc-panel__num")].some((c) => {
          const r = c.getBoundingClientRect();
          return r.bottom > pr.bottom + 1 || r.top < pr.top - 1 || r.right > innerWidth + 1;
        });
      }).length,
    );
    expect(cropped).toBe(0);
  });
});

test.describe("no javascript", () => {
  test.use({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  test("all content readable in reading order", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" }); // no-JS eagerly loads every image; don't gate on the load event
    await expectContentMatchesData(page);
    for (let i = 0; i < PANELS.length; i++) {
      const r = await page.locator(".svc-panel").nth(i).boundingBox();
      expect(r).not.toBeNull();
      expect(r!.x).toBeGreaterThanOrEqual(0);
      expect(r!.x + r!.width).toBeLessThanOrEqual(1440);
    }
    await expect(page.getByRole("heading", { level: 2, name: "Services" })).toBeVisible();
    // the stack itself is CSS: even here each panel scrolls to the top and covers the previous one
    expect(await position(page, ".svc-panel")).toBe("sticky");
  });
});
