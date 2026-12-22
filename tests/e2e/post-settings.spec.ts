/** Settings panel, slug redirects, imported posts, revisions panel. */
import { expect, test, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";
import { connect, insertPost, login, waitSaved } from "./helpers";

const sql = connect();
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await login(page);
  await sql`delete from posts where slug like 'pst-%' or slug like 'renamed-%'`;
  await sql`delete from redirects where from_slug like 'pst-%'`;
  await insertPost(sql, { slug: "pst-taken", title: "Takes a slug" });
});
test.afterAll(async () => {
  await sql`delete from posts where slug like 'pst-%' or slug like 'renamed-%'`;
  await sql`delete from redirects where from_slug like 'pst-%' or to_slug like 'renamed-%'`;
  await page.close();
  await sql.end();
});

const panel = () => page.getByTestId("settings-panel");
const edit = async (id: string) => { await page.goto(`/admin/posts/${id}/edit/`); await expect(page.locator(".doc-editor")).toBeVisible(); };
const openSettings = async () => { if (!(await panel().isVisible())) await page.getByRole("button", { name: "Settings" }).click(); await expect(panel()).toBeVisible(); };
const row = async (id: string) => (await sql`select * from posts where id = ${id}`)[0]!;

test("fields: author default, category (create), tags, date, excerpt, SEO; invalid values are reported but never block the text", async () => {
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  const id = page.url().match(/posts\/([0-9a-f-]{36})\//)![1]!;
  await page.getByLabel("Title").fill("Settings walkthrough");
  await page.keyboard.press("Enter");
  await page.keyboard.type("This opening paragraph is the source of the default excerpt.");
  await openSettings();
  await expect(panel().getByLabel("Author")).toHaveValue(ADMIN.name); // default: the current admin's name
  await expect(panel().getByLabel("Excerpt")).toHaveAttribute("placeholder", "This opening paragraph is the source of the default excerpt.");
  await expect(panel().getByLabel("SEO description")).toHaveAttribute("placeholder", /opening paragraph/);

  // category: create a new one
  await panel().getByLabel("Category").selectOption("__new");
  await panel().getByLabel("Category").fill("Field notes");
  await panel().getByRole("button", { name: "Add" }).click();
  await expect(panel().getByLabel("Category")).toHaveValue(/[0-9a-f-]{36}/);
  // tags
  await panel().getByLabel("Tags").fill("alpha");
  await panel().getByLabel("Tags").press("Enter");
  await panel().getByLabel("Tags").fill("beta, gamma");
  await expect(panel().getByRole("button", { name: "Remove tag beta" })).toBeVisible();
  // date, excerpt, seo
  await panel().getByLabel("Publish date").fill("2024-03-05T10:30");
  await panel().getByLabel("Excerpt").fill("A hand-written excerpt.");
  await panel().getByLabel("SEO title").fill("A custom SEO title");
  await panel().getByLabel("SEO description").fill("A custom SEO description.");
  await panel().getByLabel("Canonical URL").fill("https://example.com/original-article/");
  // bad values: reported per field
  await panel().getByLabel("Address (slug)").fill("pst-taken");
  await expect(panel().getByText("Another post already uses this address.")).toBeVisible({ timeout: 8000 });
  await panel().getByLabel("Address (slug)").fill("blog");
  await expect(panel().getByText(/used by another page|Use lowercase/)).toBeVisible({ timeout: 8000 });
  await panel().getByLabel("Canonical URL").fill("http://example.com/x");
  await expect(panel().getByText("The canonical URL must start with https://.")).toBeVisible({ timeout: 8000 });
  await panel().getByLabel("SEO title").fill("x".repeat(130));
  await expect(panel().getByText(/SEO title is too long \(130\/120\)/)).toBeVisible({ timeout: 8000 });
  // text typed meanwhile was still saved
  await page.locator(".doc-editor p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Still saving text.");
  await waitSaved(page);
  let r = await row(id);
  expect(JSON.stringify(r.draft_doc)).toContain("Still saving text.");
  expect(r.canonical).toBe("https://example.com/original-article/"); // the rejected http value was NOT stored
  expect(r.seo_title).toBe("A custom SEO title");
  // fix and save valid values
  await panel().getByLabel("SEO title").fill("A custom SEO title");
  await panel().getByLabel("Canonical URL").fill("https://example.com/original-article/");
  await panel().getByLabel("Address (slug)").fill("pst-settings-walkthrough");
  await waitSaved(page);
  await page.waitForTimeout(300);
  await expect(panel().getByRole("alert")).toHaveCount(0);
  r = await row(id);
  expect(r).toMatchObject({ slug: "pst-settings-walkthrough", excerpt: "A hand-written excerpt.", seo_description: "A custom SEO description." });
  expect(r.draft_published_at.toISOString()).toBe(new Date("2024-03-05T10:30").toISOString());
  expect(r.category_id).toBeTruthy();
  const tags = await sql`select t.name from post_tags pt join tags t on t.id = pt.tag_id where pt.post_id = ${id} order by t.name`;
  expect(tags.map((t) => t.name)).toEqual(["alpha", "beta", "gamma"]);
  // publish keeps the chosen date and uses the settings in the live page
  await page.getByTestId("publish-btn").click();
  await expect(page.getByTestId("post-status")).toHaveText("Published");
  r = await row(id);
  expect(r.published_at.toISOString()).toBe(new Date("2024-03-05T10:30").toISOString());
  const live = await page.request.get("/pst-settings-walkthrough/");
  const html = await live.text();
  expect(html).toContain("A custom SEO title");
  expect(html).toContain("A custom SEO description.");
  expect(html).toContain('rel="canonical" href="https://example.com/original-article/"');
  expect(html).toContain("Field notes");
  expect(html).toContain("March 5, 2024");
});

test("cover image uploads through the shared helper and is stored as a media id", async () => {
  const [p] = await sql`select id from posts where slug = 'pst-settings-walkthrough'`;
  await edit(p!.id);
  await openSettings();
  await panel().getByTestId("cover-input").setInputFiles("tests/fixtures/photo-1200.png");
  await expect(panel().getByRole("img", { name: "Cover preview" })).toBeVisible({ timeout: 30_000 });
  await panel().getByLabel("Cover alt text").fill("A pretty cover");
  await waitSaved(page);
  const r = await row(p!.id);
  expect(r.cover_media_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(r.cover_alt).toBe("A pretty cover");
  expect(await sql`select 1 from media where id = ${r.cover_media_id} and status = 'ready'`).toHaveLength(1);
});

test("renaming a published post: live URL moves only on Update, and the old URL 308-redirects forever", async ({ request }) => {
  const [p] = await sql`select id from posts where slug = 'pst-settings-walkthrough'`;
  await edit(p!.id);
  await openSettings();
  await panel().getByLabel("Address (slug)").fill("renamed-walkthrough");
  await waitSaved(page);
  expect((await request.get("/pst-settings-walkthrough/")).status()).toBe(200); // draft edit does not move the live page
  expect((await request.get("/renamed-walkthrough/", { maxRedirects: 0 })).status()).toBe(404);
  await page.getByTestId("publish-btn").click();
  await expect(page.getByTestId("notice")).toContainText("Updated.");
  const old = await request.get("/pst-settings-walkthrough/", { maxRedirects: 0 });
  expect(old.status()).toBe(308);
  expect(old.headers()["location"]).toMatch(/\/renamed-walkthrough\/$/);
  expect((await request.get("/renamed-walkthrough/")).status()).toBe(200);
  expect((await sql`select to_slug from redirects where from_slug = 'pst-settings-walkthrough'`)[0]!.to_slug).toBe("renamed-walkthrough");
  // a second rename keeps one hop: the first redirect is repointed
  await openSettings();
  await panel().getByLabel("Address (slug)").fill("renamed-again");
  await waitSaved(page);
  await page.getByTestId("publish-btn").click();
  await expect(page.getByTestId("notice")).toContainText("Updated.");
  expect((await sql`select to_slug from redirects where from_slug = 'pst-settings-walkthrough'`)[0]!.to_slug).toBe("renamed-again");
  expect((await sql`select to_slug from redirects where from_slug = 'renamed-walkthrough'`)[0]!.to_slug).toBe("renamed-again");
  const old2 = await request.get("/pst-settings-walkthrough/", { maxRedirects: 0 });
  expect(old2.headers()["location"]).toMatch(/\/renamed-again\/$/);
  await sql`delete from redirects where to_slug = 'renamed-again'`;
});

test("revisions: manual saves, publish snapshots, preview read-only, restore becomes the draft without publishing", async ({ request }) => {
  const id = await insertPost(sql, { slug: "pst-revisions", title: "Revision title", texts: ["Version one text."] });
  await edit(id);
  await page.locator(".doc-editor p").last().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("End");
  await page.keyboard.type(" First save.");
  await page.keyboard.press("ControlOrMeta+s");
  await waitSaved(page);
  await page.getByTestId("publish-btn").click();
  await expect(page.getByTestId("post-status")).toHaveText("Published");
  await page.locator(".doc-editor p").last().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("End");
  await page.keyboard.type(" Second version words.");
  await page.keyboard.press("ControlOrMeta+s");
  await waitSaved(page);
  const kinds = (await sql`select kind from post_revisions where post_id = ${id} order by created_at`).map((r) => r.kind);
  expect(kinds).toContain("manual");
  expect(kinds).toContain("publish");
  expect(kinds.filter((k) => k === "autosave").length).toBeLessThanOrEqual(1); // at most one per 5 minutes

  await page.getByRole("button", { name: "History" }).click();
  const list = page.getByTestId("revisions-panel");
  await expect(list.locator(".rv-item")).not.toHaveCount(0);
  await expect(list.locator('.rv-item[data-kind="publish"]')).toHaveCount(1);
  await expect(list.getByText("Live")).toHaveCount(1);
  // preview the published revision: read-only render of the old text
  await list.locator('.rv-item[data-kind="publish"]').getByRole("button", { name: /^Preview/ }).click();
  const dlg = page.getByRole("dialog", { name: "Revision preview" });
  await expect(dlg.getByTestId("revision-render")).toContainText("First save.");
  await expect(dlg.getByTestId("revision-render")).not.toContainText("Second version words.");
  await expect(dlg.locator("[contenteditable]")).toHaveCount(0);
  const before = await row(id);
  await dlg.getByRole("button", { name: "Restore as draft" }).click();
  await page.waitForLoadState("load");
  await expect(page.locator(".doc-editor")).toContainText("First save.", { timeout: 15_000 });
  await expect(page.locator(".doc-editor")).not.toContainText("Second version words.");
  const after = await row(id);
  expect(after.draft_revision).toBeGreaterThan(before.draft_revision);
  expect(after.status).toBe("published");
  expect(after.published_revision_id).toBe(before.published_revision_id); // restore never publishes
  expect(await (await request.get("/pst-revisions/")).text()).toContain("First save.");
  // the replaced draft was kept as a revision
  const texts = (await sql`select doc from post_revisions where post_id = ${id}`).map((r) => JSON.stringify(r.doc));
  expect(texts.some((t) => t.includes("Second version words."))).toBe(true);
});

test("imported posts are editable and keep their date and byline", async () => {
  const [src] = await sql`select p.id, p.title, p.published_at, a.display_name from posts p join authors a on a.id = p.author_id where p.slug = 'how-to-choose-the-right-social-media-marketing-agency-in-noida'`;
  expect(src).toBeTruthy();
  // work on a clone so the shared fixture post stays untouched for other specs
  const id = await insertPost(sql, { slug: "pst-imported-clone", title: src!.title as string, texts: ["Imported body."], authorName: src!.display_name as string, publishedAt: (src!.published_at as Date).toISOString() });
  await edit(id);
  await openSettings();
  await expect(panel().getByLabel("Author")).toHaveValue(src!.display_name as string);
  const shown = await panel().getByLabel("Publish date").inputValue();
  expect(shown).toBe(await page.evaluate((iso) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }, (src!.published_at as Date).toISOString()));
  await page.locator(".doc-editor p").last().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("End");
  await page.keyboard.type(" Edited after import.");
  await waitSaved(page);
  await page.getByTestId("publish-btn").click();
  await expect(page.getByTestId("post-status")).toHaveText("Published");
  const r = await row(id);
  expect(r.published_at.toISOString()).toBe((src!.published_at as Date).toISOString());
  const a = (await sql`select display_name from authors where id = ${r.author_id}`)[0]!;
  expect(a.display_name).toBe(src!.display_name);
});
