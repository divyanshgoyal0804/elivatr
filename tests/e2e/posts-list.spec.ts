import { expect, test, type Page } from "@playwright/test";
import { connect, insertPost, login } from "./helpers";

const sql = connect();
/** Raw API calls need an Origin header like a browser would send (CSRF check). */
const ORIGIN = { Origin: `http://localhost:${process.env.PORT ?? 3100}` };
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await login(page);
  await sql`delete from posts where slug like 'plt-%'`;
  await insertPost(sql, { slug: "plt-zebra-notes", title: "Zebra crossing notes" });
  await insertPost(sql, { slug: "plt-apple", title: "Apple orchard diary", texts: ["Apples."] });
  await insertPost(sql, { slug: "plt-slug-only-quokka", title: "Something else entirely" });
  await insertPost(sql, { slug: "plt-100-percent", title: "100% real_deal" });
  await insertPost(sql, { slug: "plt-trashed-one", title: "Trashed treasure", status: "trashed" });
});
test.afterAll(async () => { await sql`delete from posts where slug like 'plt-%'`; await page.close(); await sql.end(); });

const rows = () => page.locator('[data-testid="posts-table"] tbody tr');

test("list shows title, status, updated and published columns; imported posts are listed as published", async () => {
  await page.goto("/admin/posts/");
  await expect(page.getByRole("columnheader", { name: "Title" })).toBeVisible();
  for (const h of ["Status", "Updated", "Published"]) await expect(page.getByRole("columnheader", { name: h })).toBeVisible();
  const imported = page.locator("tr", { hasText: "How to Choose the Right Social Media Marketing Agency" });
  await expect(imported.locator(".pl-status")).toHaveText("Published");
  await expect(imported.getByRole("link", { name: "View live" })).toHaveAttribute("href", /\/how-to-choose/);
  await expect(page.getByRole("link", { name: "New post" })).toBeVisible();
});

test("search is server-side (?q=), debounced, case-insensitive, matches title or slug, and escapes wildcards", async () => {
  await page.goto("/admin/posts/");
  await page.getByLabel("Search posts by title or address").fill("ZEBRA");
  await expect(page).toHaveURL(/\?q=ZEBRA/);
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText("Zebra crossing notes");
  await page.getByLabel("Search posts by title or address").fill("quokka"); // slug only
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText("Something else entirely");
  await page.getByLabel("Search posts by title or address").fill("%");
  await expect(page).toHaveURL(/q=%25/);
  await expect(rows()).toHaveCount(1); // only the title that literally contains '%'
  await expect(rows().first()).toContainText("100% real_deal");
  await page.getByLabel("Search posts by title or address").fill("nothing-matches-this");
  await expect(page.getByTestId("posts-empty")).toContainText("No posts match");
  // direct URL works without JS state
  await page.goto("/admin/posts/?q=apple");
  await expect(rows()).toHaveCount(1);
  await expect(page.getByLabel("Search posts by title or address")).toHaveValue("apple");
});

test("status tabs filter All / Drafts / Published / Trash", async () => {
  await page.goto("/admin/posts/");
  await expect(page.locator("tr", { hasText: "Trashed treasure" })).toHaveCount(0); // All hides trash
  await page.getByRole("link", { name: /^Trash/ }).click();
  await expect(page).toHaveURL(/status=trash/);
  await expect(page.locator("tr", { hasText: "Trashed treasure" })).toHaveCount(1);
  await expect(page.locator("tr", { hasText: "Zebra" })).toHaveCount(0);
  await page.getByRole("link", { name: /^Published/ }).click();
  await expect(rows().first().locator(".pl-status")).toHaveText("Published");
  await expect(page.locator("tr", { hasText: "Zebra" })).toHaveCount(0);
  await page.getByRole("link", { name: /^Drafts/ }).click();
  await expect(page.locator("tr", { hasText: "Zebra" })).toHaveCount(1);
  await expect(page.getByRole("link", { name: /^Drafts/ })).toHaveAttribute("aria-current", "page");
});

test("trash → restore, and Delete permanently exists only in Trash and needs a confirmation", async () => {
  await page.goto("/admin/posts/?q=apple");
  const row = rows().first();
  await expect(row.getByRole("button", { name: "Delete permanently" })).toHaveCount(0);
  await row.getByRole("button", { name: "Trash" }).click();
  await expect(page.getByTestId("posts-empty")).toBeVisible();
  await page.goto("/admin/posts/?status=trash&q=apple");
  const t = rows().first();
  await expect(t.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await t.getByRole("button", { name: "Delete permanently" }).click();
  await expect(t.getByRole("button", { name: "Confirm delete forever" })).toBeVisible();
  await t.getByRole("button", { name: "Cancel" }).click(); // nothing deleted
  expect((await sql`select 1 from posts where slug = 'plt-apple'`).length).toBe(1);
  await t.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByTestId("posts-empty")).toBeVisible();
  await page.goto("/admin/posts/?q=apple");
  await expect(rows()).toHaveCount(1);
  // now trash again and delete for real
  await rows().first().getByRole("button", { name: "Trash" }).click();
  await expect(page.getByTestId("posts-empty")).toBeVisible(); // the action finished and the list refreshed
  await page.goto("/admin/posts/?status=trash&q=apple");
  await rows().first().getByRole("button", { name: "Delete permanently" }).click();
  await rows().first().getByRole("button", { name: "Confirm delete forever" }).click();
  await expect(page.getByTestId("posts-empty")).toBeVisible();
  expect((await sql`select 1 from posts where slug = 'plt-apple'`).length).toBe(0);
  // the API refuses to delete anything that is not in the trash
  const [p] = await sql`select id from posts where slug = 'plt-zebra-notes'`;
  const r = await page.request.post(`/api/admin/posts/${p!.id}/delete/`, { data: {}, headers: ORIGIN });
  expect(r.status()).toBe(422);
  expect((await sql`select 1 from posts where slug = 'plt-zebra-notes'`).length).toBe(1);
});

test("a published post with draft edits is flagged 'has unpublished changes'", async () => {
  const id = await insertPost(sql, { slug: "plt-flagged", title: "Flagged post", texts: ["v1"] });
  const pub = await page.request.post(`/api/admin/posts/${id}/publish/`, { data: { baseRevision: 0 }, headers: ORIGIN });
  expect(pub.ok()).toBe(true);
  await page.goto("/admin/posts/?q=flagged");
  await expect(rows().first()).not.toContainText("unpublished changes");
  await page.goto(`/admin/posts/${id}/edit/`);
  await page.locator(".doc-editor p").last().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("End");
  await page.keyboard.type(" and v2");
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.goto("/admin/posts/?q=flagged");
  await expect(rows().first()).toContainText("Published");
  await expect(rows().first()).toContainText("has unpublished changes");
});
