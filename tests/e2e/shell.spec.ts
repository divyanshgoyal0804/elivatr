import { expect, test, type Page } from "@playwright/test";

const indicatorBox = async (page: Page) => {
  const el = page.locator(".nav-indicator");
  await expect(el).toHaveAttribute("data-ready", "true");
  return el.boundingBox();
};
const linkBox = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).boundingBox();

test.describe("desktop header", () => {
  test.use({ viewport: { width: 1366, height: 800 } });

  test("indicator is positioned on direct load without animating", async ({ page }) => {
    await page.goto("/about/");
    const ind = page.locator(".nav-indicator");
    await expect(ind).toHaveAttribute("data-ready", "true");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Elevating Brands!");
    // while first placement happens no transition is enabled
    const b = await indicatorBox(page);
    const l = await linkBox(page, "About");
    expect(Math.abs(b!.x - l!.x)).toBeLessThan(2);
    expect(Math.abs(b!.width - l!.width)).toBeLessThan(2);
  });

  test("home has no active tab", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".nav-indicator")).toHaveAttribute("data-ready", "false");
  });

  test("indicator travels on navigation, and follows back/forward", async ({ page }) => {
    await page.goto("/work/");
    await expect(page.locator(".nav-indicator")).toHaveAttribute("data-animate", "true");
    const main = page.getByRole("navigation", { name: "Main" });
    await main.getByRole("link", { name: "Contact", exact: true }).click();
    await expect(page).toHaveURL(/\/contact\/$/);
    await expect.poll(async () => Math.abs((await indicatorBox(page))!.x - (await linkBox(page, "Contact"))!.x)).toBeLessThan(2);
    await page.goBack();
    await expect(page).toHaveURL(/\/work\/$/);
    await expect.poll(async () => Math.abs((await indicatorBox(page))!.x - (await linkBox(page, "Work"))!.x)).toBeLessThan(2);
    await page.goForward();
    await expect(page).toHaveURL(/\/contact\/$/);
    await expect.poll(async () => Math.abs((await indicatorBox(page))!.x - (await linkBox(page, "Contact"))!.x)).toBeLessThan(2);
  });

  test("service route and work detail map to their tabs", async ({ page }) => {
    await page.goto("/seo/");
    await expect.poll(async () => Math.abs((await indicatorBox(page))!.x - (await linkBox(page, "Services"))!.x)).toBeLessThan(2);
    await page.goto("/blum-ice-cream/");
    await expect.poll(async () => Math.abs((await indicatorBox(page))!.x - (await linkBox(page, "Work"))!.x)).toBeLessThan(2);
  });

  test("keyboard: skip link, tab order through header", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    const order = ["Elivatr", "Work", "Services", "Services menu", "About", "Case Studies", "Contact", "Schedule a Call"];
    for (const name of order) {
      await page.keyboard.press("Tab");
      await expect(page.locator(":focus")).toHaveAccessibleName(name);
    }
  });

  test("services dropdown: toggle, Escape returns focus, outside click closes", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Services menu" });
    const panel = page.locator(".dropdown");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Services", exact: true })).toHaveAttribute("href", "/#services");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("link")).toHaveText([
      "Brand Identity", "Packaging Design", "Social Media Marketing", "Google/Meta ads", "Website Development", "SEO",
    ]);
    await page.keyboard.press("Tab");
    await expect(panel.getByRole("link", { name: "Brand Identity" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.mouse.click(300, 400);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("dropdown link navigates and closes", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Services menu" }).click();
    await page.locator(".dropdown").getByRole("link", { name: "SEO" }).click();
    await expect(page).toHaveURL(/\/seo\/$/);
    await expect(page.getByRole("button", { name: "Services menu" })).toHaveAttribute("aria-expanded", "false");
  });

  test("schedule a call opens original destination safely", async ({ page }) => {
    await page.goto("/");
    const cta = page.getByRole("banner").getByRole("link", { name: "Schedule a Call" });
    await expect(cta).toHaveAttribute("href", "https://calendly.com/thegauravpy");
    await expect(cta).toHaveAttribute("target", "_blank");
    await expect(cta).toHaveAttribute("rel", /noopener/);
  });

  test("footer links and derived contact hrefs", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: "Career" })).toHaveAttribute("href", "/career/");
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy-policy/");
    await expect(footer.getByRole("link", { name: "+919310766684" })).toHaveAttribute("href", "tel:+919310766684");
    await expect(footer.getByRole("link", { name: "hello@elivatr.com" })).toHaveAttribute("href", "mailto:hello@elivatr.com");
    await expect(footer.getByText("Elivatr© 2022-2025, All Right Reserved")).toBeVisible();
    expect(await page.content()).not.toMatch(/18884567890|loremips/);
  });
});

test.describe("phone menu", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("opens as modal dialog, traps focus, Escape returns focus", async ({ page }) => {
    await page.goto("/about/");
    const opener = page.getByRole("button", { name: "Open menu" });
    const box = await opener.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();

    // Tab many times: focus must never leave the dialog
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("services accordion, ≥44px targets, contact details, navigation closes menu", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    const services = dialog.getByRole("button", { name: "Services" });
    await expect(services).toHaveAttribute("aria-expanded", "false");
    await services.click();
    await expect(services).toHaveAttribute("aria-expanded", "true");
    for (const l of await dialog.getByRole("link").all()) {
      if (!(await l.isVisible())) continue;
      const b = await l.boundingBox();
      expect(b!.height, await l.innerText()).toBeGreaterThanOrEqual(43.5);
    }
    await expect(dialog.getByRole("link", { name: "Schedule a Call" })).toHaveAttribute("href", "https://calendly.com/thegauravpy");
    await expect(dialog.getByRole("link", { name: "+91 9310766684" })).toHaveAttribute("href", "tel:+919310766684");
    await expect(dialog.getByRole("link", { name: "hello@elivatr.com" })).toHaveAttribute("href", "mailto:hello@elivatr.com");
    await expect(dialog.getByText("Elevating Startups and Businesses to Build Brands and Unlock Growth.")).toBeVisible();
    await dialog.getByRole("link", { name: "SEO" }).click();
    await expect(page).toHaveURL(/\/seo\/$/);
    await expect(dialog).toBeHidden();
  });

  test("no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("redirects (permanent, one hop)", () => {
  for (const [from, to] of [
    ["/portfolio-item/project1/", "/portfolio-item/about-intraglobe/"],
    ["/2026/12/", "/blog/"],
    ["/2026/12/12/", "/blog/"],
    ["/2026/09/25/", "/blog/"],
  ] as const) {
    test(`${from} -> ${to}`, async ({ request }) => {
      const res = await request.get(from, { maxRedirects: 0 });
      expect([301, 308]).toContain(res.status());
      expect(new URL(res.headers()["location"]!, "http://x").pathname).toBe(to);
      const dest = await request.get(to, { maxRedirects: 0 });
      expect(dest.status()).toBe(200);
    });
  }
});
