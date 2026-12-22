import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { ADMIN, FIXTURE_FILE } from "./global-setup";

const POST1 = "/how-to-choose-the-right-social-media-marketing-agency-in-noida/";
const POST2 = "/social-media-marketing-agency-in-noida-2/";
const fixtures = () => JSON.parse(fs.readFileSync(FIXTURE_FILE, "utf8")) as { draftMedia: string; unpubMedia: string };

test.describe("access control", () => {
  test("anonymous /admin/posts/ redirects to login", async ({ request }) => {
    const res = await request.get("/admin/posts/", { maxRedirects: 0 });
    expect([307, 308]).toContain(res.status());
    expect(res.headers()["location"]).toContain("/admin/login/");
  });

  test("anonymous admin API returns 401", async ({ request }) => {
    const res = await request.get("/api/admin/posts/");
    expect(res.status()).toBe(401);
    expect(await res.text()).not.toContain("E2E Draft");
  });

  test("public sign-up is disabled", async ({ request }) => {
    const res = await request.post("/api/auth/sign-up/email", { data: { email: "x@example.test", password: "a-very-long-password", name: "x" } });
    expect(res.ok()).toBe(false);
  });

  test("drafts and unpublished posts are never served at their slug", async ({ request }) => {
    for (const slug of ["e2e-draft-secret", "e2e-unpublished"]) {
      const res = await request.get(`/${slug}/`);
      expect(res.status()).toBe(404);
      expect(await res.text()).not.toContain("secret body");
    }
  });

  test("unpublished media is 404 anonymously, published media streams", async ({ request }) => {
    const f = fixtures();
    expect((await request.get(`/media/${f.draftMedia}/`)).status()).toBe(404);
    expect((await request.get(`/media/${f.unpubMedia}/`)).status()).toBe(404);
    expect((await request.get(`/media/not-a-uuid/`)).status()).toBe(404);
    const html = await (await request.get(POST1)).text();
    const id = /\/media\/([0-9a-f-]{36})\//.exec(html)![1];
    const res = await request.get(`/media/${id}/`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toMatch(/^image\//);
  });

  test("drafts do not leak into archives, sitemap or the API", async ({ request }) => {
    const blog = await (await request.get("/blog/")).text();
    expect(blog).not.toContain("E2E Draft");
    expect(blog).not.toContain("E2E Unpublished");
    const sm = await (await request.get("/sitemap.xml")).text();
    expect(sm).not.toContain("e2e-draft-secret");
    expect(sm).not.toContain("e2e-unpublished");
  });
});

test.describe("sitemap and robots", () => {
  test("sitemap lists published posts and archives", async ({ request }) => {
    const sm = await (await request.get("/sitemap.xml")).text();
    expect(sm).toContain(POST1);
    expect(sm).toContain(POST2);
    expect(sm).toContain("/blog/");
    expect(sm).toContain("/category/social-media-marketing/");
    expect(sm).toContain("/author/thegauravpy/");
    expect(sm).toContain("/terms-of-service/"); // the live sitemap listed it (Task 7 ruling: include, keep unlinked)
    expect(sm).not.toContain("/admin");
  });

  test("robots disallows admin, api and preview", async ({ request }) => {
    const txt = await (await request.get("/robots.txt")).text();
    for (const p of ["/admin", "/api", "/preview"]) expect(txt).toContain(`Disallow: ${p}`);
  });
});

test.describe("public blog", () => {
  test("/blog/ lists the imported posts", async ({ page }) => {
    await page.goto("/blog/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Discover The Industry Insights");
    const cards = page.locator("main article"); // the sidebar's Recent Posts repeats these links
    await expect(cards.getByRole("link", { name: "How to Choose the Right Social Media Marketing Agency in Noida" })).toBeVisible();
    await expect(cards.getByRole("link", { name: "Social Media Marketing Agency in Noida", exact: true })).toBeVisible();
    await expect(page.getByText("december 12, 2026", { exact: false })).toBeVisible();
    await expect(page.getByText("read more").first()).toBeVisible();
  });

  for (const [url, expected] of [
    ["/category/social-media-marketing/", 2],
    ["/tag/social-media-marketing/", 1],
    ["/tag/social-media-marketing-agency-in-noida/", 1],
    ["/author/elivatr/", 1],
    ["/author/thegauravpy/", 1],
  ] as const) {
    test(`archive ${url}`, async ({ page }) => {
      await page.goto(url);
      await expect(page.locator("main article")).toHaveCount(expected);
    });
  }

  test("unknown archive and page 2 are 404", async ({ request }) => {
    expect((await request.get("/category/nope/")).status()).toBe(404);
    expect((await request.get("/blog/page/2/")).status()).toBe(404);
  });

  test("article renders title, byline, date, headings and images", async ({ page }) => {
    await page.goto(POST2);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Social Media Marketing Agency in Noida");
    await expect(page.getByText("Elivatr Creative Agency")).toBeVisible();
    await expect(page.getByText("September 25, 2026")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "What Is Social Media Marketing?" })).toBeVisible();
    await expect(page.locator(".doc table")).toHaveCount(1);
    const imgs = page.locator(".doc img");
    expect(await imgs.count()).toBe(6);
    await imgs.first().scrollIntoViewIfNeeded();
    await expect.poll(() => imgs.first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  });

  test("date archives still redirect to /blog/", async ({ request }) => {
    const res = await request.get("/2026/12/", { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toContain("/blog/");
  });
});

test.describe("admin login", () => {
  test("login with the admin created by the setup script", async ({ page }) => {
    await page.goto("/admin/login/");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await page.getByLabel("Email").fill(ADMIN.email);
    await page.getByLabel("Password").fill("wrong-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Password").fill(ADMIN.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/admin/posts/");
    await expect(page.getByRole("heading", { name: "Posts" })).toBeVisible();
    await expect(page.getByText("E2E Draft Secret")).toBeVisible();
    // authenticated API + draft media now allowed
    const api = await page.request.get("/api/admin/posts/");
    expect(api.status()).toBe(200);
    expect((await page.request.get(`/media/${fixtures().draftMedia}/`)).status()).toBe(200);
  });
});
