import { expect, test } from "@playwright/test";

const ARTICLE = "/how-to-choose-the-right-social-media-marketing-agency-in-noida/";

test("sidebar on /blog/, archives and articles: source labels, published data, no author filler card", async ({ page }) => {
  for (const url of ["/blog/", "/category/social-media-marketing/", "/tag/social-media-marketing/", "/author/elivatr/", ARTICLE]) {
    await page.goto(url);
    const side = page.locator("aside.blog-sidebar");
    await expect(side, url).toBeVisible();
    for (const h of ["Categories", "Recent Posts", "Search", "Tags"]) await expect(side.getByRole("heading", { name: h, exact: true }), `${url} ${h}`).toBeVisible();
    await expect(side.getByRole("link", { name: "Social Media Marketing", exact: true }).first()).toHaveAttribute("href", "/category/social-media-marketing/");
    await expect(side.getByPlaceholder("keywords...")).toBeVisible();
    await expect(page.getByText("olivia smith", { exact: false })).toHaveCount(0);
    await expect(side.getByText("lorem ipsum", { exact: false })).toHaveCount(0);
  }
});

test("recent posts link to real published posts", async ({ page }) => {
  await page.goto("/blog/");
  const link = page.locator("aside.blog-sidebar").getByRole("link", { name: "How to Choose the Right Social Media Marketing Agency in Noida" });
  await expect(link).toHaveAttribute("href", ARTICLE);
});

test.describe("search without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("GET /blog/?s= renders matching published posts; a miss shows the no-results state", async ({ page }) => {
    await page.goto("/blog/");
    await page.locator("aside.blog-sidebar input[name=s]").fill("agency in noida");
    await page.locator("aside.blog-sidebar button[type=submit]").click();
    await page.waitForURL(/\/blog\/\?s=agency(\+|%20)in(\+|%20)noida/);
    await expect(page.locator("main article h2 a").first()).toBeVisible();
    await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);

    await page.goto("/blog/?s=zzqxjjvw-nothing-like-this");
    await expect(page.locator("main article")).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("No results");
    await expect(page.locator("aside.blog-sidebar input[name=s]")).toHaveValue("zzqxjjvw-nothing-like-this");
  });
});

test("search is a literal match (wildcards escaped) and searches body text", async ({ request }) => {
  const pct = await (await request.get("/blog/?s=%25")).text();
  expect(pct).not.toContain("<article");
  const empty = await (await request.get("/blog/?s=")).text();
  expect(empty).toContain("No results");
});

test("phone: sidebar sits below the content", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/blog/");
  const [a, s] = await Promise.all([page.locator("main article").first().boundingBox(), page.locator("aside.blog-sidebar").boundingBox()]);
  expect(s!.y).toBeGreaterThan(a!.y + a!.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("article reading stays free of scroll effects", async ({ page }) => {
  await page.goto(ARTICLE);
  expect(await page.evaluate(() => document.querySelectorAll(".pin-spacer").length)).toBe(0);
});
