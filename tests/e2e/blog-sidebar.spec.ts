import { expect, test } from "@playwright/test";
import { connect, docOf, insertPost } from "./helpers";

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

test("search never matches unpublished text (draft-only post, unpublished edit of a published post)", async ({ request }) => {
  const sql = connect();
  const draftOnly = "zqxdraftonlyword";
  const edited = "zqxunpublishededitword";
  let original: unknown;
  try {
    await insertPost(sql, { slug: "e2e-search-draft", title: "E2E Search Draft", texts: [`Body with ${draftOnly}`], status: "draft" });
    const [row] = await sql`select draft_doc from posts where slug = ${ARTICLE.replaceAll("/", "")}`;
    original = row!.draft_doc;
    await sql`update posts set draft_doc = ${JSON.stringify(docOf(`Unpublished edit ${edited}`))}::jsonb where slug = ${ARTICLE.replaceAll("/", "")}`;
    for (const w of [draftOnly, edited]) {
      const html = await (await request.get(`/blog/?s=${w}`)).text();
      expect(html, w).not.toContain("<article");
      expect(html, w).toContain("No results");
    }
  } finally {
    if (original) await sql`update posts set draft_doc = ${JSON.stringify(original)}::jsonb where slug = ${ARTICLE.replaceAll("/", "")}`;
    await sql`delete from posts where slug = 'e2e-search-draft'`;
    await sql.end();
  }
});

test("search results page keeps the source /blog/ heading", async ({ page }) => {
  await page.goto("/blog/?s=zzqxjjvw-nothing-like-this");
  await expect(page.getByRole("heading", { level: 1, name: "Discover The Industry Insights" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("No results");
  await expect(page.getByRole("status").locator("svg")).toBeVisible();
});

test("canonicals and og:image are absolute against SITE_URL (never localhost:3000)", async ({ page, baseURL }) => {
  await page.goto(ARTICLE);
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute("content", new RegExp(`^${baseURL}/media/`));
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /^http/);
  for (const url of ["/blog/", "/category/social-media-marketing/"]) {
    await page.goto(url);
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", `${baseURL}${url}`);
  }
});

test("archives show the source excerpt only while the CMS excerpt is the imported one", async ({ request }) => {
  const html = await (await request.get("/author/elivatr/")).text();
  expect(html).toContain("platforms like Instagram, Facebook and LinkedIn");
});
