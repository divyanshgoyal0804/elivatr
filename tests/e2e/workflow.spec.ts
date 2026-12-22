/**
 * Spec §8.3 end to end, as ONE long test: write → format → media → reload → preview → publish → compare as a signed-out
 * visitor → edit without publishing → update → unpublish → trash/restore. Screenshots and a video go to docs/evidence/editor/.
 */
import fs from "node:fs";
import { config } from "dotenv";
import postgres from "postgres";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";

config({ path: [".env.local", ".env"] });
const sql = postgres(process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test", { max: 2 });
const SHOTS = "docs/evidence/editor";
const TITLE = "A field guide to quiet publishing";
const SLUG = "a-field-guide-to-quiet-publishing";

test.use({ actionTimeout: 15_000 });

const fixture = (n: string) => `tests/fixtures/${n}`;

test("§8.3 write, format, media, preview, publish, compare, update, unpublish, trash and restore", async ({ browser }) => {
  test.setTimeout(480_000);
  await sql`delete from posts where slug like ${SLUG + "%"} or title = ${TITLE}`;
  fs.mkdirSync(SHOTS, { recursive: true });
  const ctx: BrowserContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, recordVideo: { dir: "test-results/video", size: { width: 1440, height: 1000 } } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  const page: Page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  const visitorCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const visitor = await visitorCtx.newPage();

  const body = () => page.locator(".doc-editor");
  const photo = () => body().locator('figure[data-type="image"]');
  const video = () => body().locator('figure[data-type="video"]');
  const mtoolbar = () => page.getByRole("toolbar", { name: /Photo options|Video options/ });
  const saveState = () => page.getByTestId("save-state");
  const pending = () => page.getByTestId("pending-uploads");
  const px = async (l: Locator) => (await l.boundingBox())!;
  const edOrder = () => body().evaluate((el) => Array.from(el.children).map((c) => (c as HTMLElement).dataset.type ?? c.tagName.toLowerCase()));
  const word = async (text: string) => {
    const para = body().locator("p", { hasText: text }).first();
    const full = await para.innerText();
    const idx = full.indexOf(text);
    await para.click({ position: { x: 2, y: 4 } });
    await page.keyboard.press("Home");
    for (let i = 0; i < idx; i++) await page.keyboard.press("ArrowRight");
    for (let i = 0; i < text.length; i++) await page.keyboard.press("Shift+ArrowRight");
  };
  const clickRight = (l: Locator) => l.click({ position: { x: 640, y: 6 } });
  let postId = "";

  await test.step("sign in and open a new post", async () => {
    await page.goto("/admin/login/");
    await page.getByLabel("Email").fill(ADMIN.email);
    await page.getByLabel("Password").fill(ADMIN.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/admin/posts/");
    await page.goto("/admin/posts/new/");
    await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
    postId = page.url().match(/posts\/([0-9a-f-]{36})\//)![1]!;
    await page.getByLabel("Title").fill(TITLE);
    await page.keyboard.press("Enter");
    await expect(body()).toBeFocused();
  });

  await test.step("type an ordinary English article (autosave kicks in on its own)", async () => {
    await page.keyboard.type("Good publishing starts with patience. The first draft is rarely the best one, so we read it aloud, trim what drags and keep what sings.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("A second paragraph follows. It explains why a calm layout matters, and why the words should always come first.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("The closing paragraph says goodbye and promises more.");
    await expect(saveState()).toHaveText(/Unsaved changes|Saving…/);
    // no Cmd+S: the debounce alone must save within a couple of seconds
    await expect(saveState()).toHaveText("Saved", { timeout: 8_000 });
    const [row] = await sql`select draft_revision, title from posts where id = ${postId}`;
    expect(row!.title).toBe(TITLE);
    expect(row!.draft_revision).toBeGreaterThan(0);
  });

  await test.step("format two selections with different fonts and sizes; italicise a phrase", async () => {
    await word("patience");
    await page.getByRole("button", { name: /^Font:/ }).click();
    await page.getByRole("menuitemradio", { name: "Source Serif" }).click();
    const size = page.getByLabel("Font size in pixels");
    await size.click(); await size.fill("28"); await size.press("Enter");
    await expect(body().locator("span", { hasText: "patience" })).toHaveAttribute("style", /font-size: 28px/);
    await word("trim what drags");
    await page.getByRole("button", { name: /^Font:/ }).click();
    await page.getByRole("menuitemradio", { name: "JetBrains Mono" }).click();
    await size.click(); await size.fill("20"); await size.press("Enter");
    await expect(body().locator("span", { hasText: "trim what drags" })).toHaveAttribute("style", /font-size: 20px/);
    await word("calm layout");
    await page.keyboard.press("ControlOrMeta+i");
    await expect(body().locator("em", { hasText: "calm layout" })).toHaveCount(1);
  });

  await test.step("photo between sentences → 43% → wrap; video between paragraphs at 520px; drag above the photo; caption", async () => {
    const sentence = "Good publishing starts with patience.";
    await body().locator("p").first().click({ position: { x: 2, y: 4 } });
    await page.keyboard.press("Home");
    for (let i = 0; i < sentence.length; i++) await page.keyboard.press("ArrowRight"); // caret right after sentence one
    await page.waitForTimeout(250);
    await page.getByTestId("insert-image").setInputFiles(fixture("photo-1200.png"));
    await expect(photo()).toHaveCount(1);
    await expect(pending()).toHaveCount(0, { timeout: 60_000 });
    await photo().locator("img").click();
    await mtoolbar().getByLabel("Alt text", { exact: true }).fill("A sample photograph");
    await mtoolbar().getByRole("button", { name: "Percent of column" }).click();
    const w = mtoolbar().getByLabel("Width in percent");
    await w.fill("43"); await w.press("Enter");
    await expect(mtoolbar().getByTestId("media-readout")).toHaveText("43%");
    await mtoolbar().getByRole("button", { name: "Wrap text around" }).click();
    await expect(photo()).toHaveClass(/doc-media--wrap/);

    await clickRight(body().locator("p").last());
    await page.keyboard.press("Home");
    await page.waitForTimeout(250);
    await page.getByTestId("insert-video").setInputFiles(fixture("tiny.mp4"));
    await expect(video()).toHaveCount(1);
    await expect(pending()).toHaveCount(0, { timeout: 60_000 });
    await expect(video().locator("video")).toBeVisible();
    await mtoolbar().getByRole("button", { name: "Pixels", exact: true }).click();
    const vw = mtoolbar().getByLabel("Width in pixels");
    await vw.fill("520"); await vw.press("Enter");
    await expect(mtoolbar().getByTestId("media-readout")).toContainText("520 ×");
    await video().getByLabel("Caption").fill("A short demo clip");
    await video().getByLabel("Caption").press("Enter");

    await video().locator("video").hover();
    const grip = await px(video().locator(".doc-media__grip"));
    const target = await px(photo());
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 40, grip.y - 40, { steps: 6 });
    await page.mouse.move(target.x + target.width / 2, target.y + 6, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect.poll(async () => (await edOrder()).filter((t) => t === "image" || t === "video")).toEqual(["video", "image"]);
    // a caption on the photo too (caption lives under the figure)
    await photo().locator("img").click();
    await photo().getByLabel("Caption").fill("The photograph, captioned");
    await photo().getByLabel("Caption").press("Enter");
  });

  let editorSnapshot: { order: string[]; text: string[] };
  await test.step("Cmd+S, reload, identical", async () => {
    await page.keyboard.press("ControlOrMeta+s");
    await expect(saveState()).toHaveText("Saved", { timeout: 15_000 });
    const snap = async () => ({ order: await edOrder(), text: await body().locator("p").allInnerTexts() });
    editorSnapshot = await snap();
    await page.reload();
    await expect(photo().locator("img")).toBeVisible();
    expect(await snap()).toEqual(editorSnapshot);
    await expect(page.getByTestId("local-copy-banner")).toHaveCount(0); // saved text never leaves a stale browser copy
    await expect(photo()).toHaveClass(/doc-media--wrap/);
    expect(Math.round((await px(video().locator("video"))).width)).toBe(520);
    await expect(saveState()).toHaveText("Saved");
    await page.screenshot({ path: `${SHOTS}/workflow-editor-1440.png` });
  });

  await test.step("preview at desktop and phone width (new tab, noindex, private no-store)", async () => {
    const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Preview" }).click()]);
    await popup.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/preview\/$/);
    await expect(popup.locator("article h1")).toHaveText(TITLE);
    await expect(popup.locator("meta[name=robots]").first()).toHaveAttribute("content", /noindex/);
    await popup.setViewportSize({ width: 1440, height: 1000 });
    await popup.locator(".doc figure img").first().waitFor();
    await popup.waitForTimeout(500);
    await popup.screenshot({ path: `${SHOTS}/preview-desktop-1440.png` });
    const res = await page.request.get(popup.url());
    expect(res.headers()["cache-control"]).toMatch(/private/);
    expect(res.headers()["cache-control"]).toMatch(/no-store/);
    expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
    await popup.getByRole("link", { name: "Phone" }).click();
    const frame = popup.locator("iframe[title^='Phone preview']");
    await expect(frame).toBeVisible();
    expect(Math.round((await frame.boundingBox())!.width)).toBe(390);
    const inner = popup.frameLocator("iframe[title^='Phone preview']");
    await expect(inner.locator("article h1")).toHaveText(TITLE);
    await inner.locator(".doc figure img").first().waitFor();
    await popup.waitForTimeout(500);
    await popup.screenshot({ path: `${SHOTS}/preview-phone-390.png` });
    await popup.close();
  });

  await test.step("settings: derived placeholders, then publish", async () => {
    await page.getByRole("button", { name: "Settings" }).click();
    const panel = page.getByTestId("settings-panel");
    await expect(panel.getByLabel("Address (slug)")).toHaveAttribute("placeholder", SLUG);
    await expect(panel.getByLabel("Excerpt")).toHaveAttribute("placeholder", /^Good publishing starts with patience\./);
    await expect(panel.getByLabel("SEO title")).toHaveAttribute("placeholder", TITLE);
    await page.screenshot({ path: `${SHOTS}/workflow-settings-1440.png` });
    await expect(page.getByTestId("post-status")).toHaveText("Draft");
    // anonymous cannot see it yet
    expect((await visitor.request.get(`/${SLUG}/`)).status()).toBe(404);
    await page.getByTestId("publish-btn").click();
    await expect(page.getByTestId("notice")).toContainText("Published.");
    await expect(page.getByTestId("post-status")).toHaveText("Published");
    await expect(page.getByTestId("publish-btn")).toHaveText("Update");
    const [row] = await sql`select slug, status, excerpt, published_revision_id from posts where id = ${postId}`;
    expect(row).toMatchObject({ slug: SLUG, status: "published" });
    expect(row!.excerpt).toMatch(/^Good publishing starts with patience\./);
  });

  await test.step("a signed-out visitor sees the same article", async () => {
    await visitor.goto(`/${SLUG}/`);
    await expect(visitor.locator("article h1")).toHaveText(TITLE);
    await visitor.locator(".doc figure img").first().waitFor();
    await visitor.waitForTimeout(400);
    // same text, in order
    expect(await visitor.locator(".doc > p").allInnerTexts()).toEqual(editorSnapshot.text);
    // same block order (figures vs paragraphs)
    const pubOrder = await visitor.locator(".doc").evaluate((el) => Array.from(el.children).map((c) => (c.tagName === "FIGURE" ? (c.querySelector("video") ? "video" : "image") : c.tagName.toLowerCase())));
    expect(pubOrder).toEqual(editorSnapshot.order);
    // same fonts and sizes (computed styles)
    const style = (p: Page, sel: string, text: string) => p.locator(sel, { hasText: text }).first().evaluate((e) => { const c = getComputedStyle(e); return { fam: c.fontFamily, size: c.fontSize, style: c.fontStyle }; });
    for (const phrase of ["patience", "trim what drags"]) {
      expect(await style(visitor, ".doc span", phrase), phrase).toEqual(await style(page, ".doc-editor span", phrase));
    }
    expect((await style(visitor, ".doc em", "calm layout")).style).toBe("italic");
    expect((await style(visitor, ".doc span", "patience")).size).toBe("28px");
    expect((await style(visitor, ".doc span", "trim what drags")).size).toBe("20px");
    // media widths: photo 43% of the column, video 520px capped by the column; captions
    const col = await visitor.locator(".doc").evaluate((el) => el.clientWidth);
    const imgW = (await visitor.locator(".doc figure:has(img)").first().boundingBox())!.width;
    const vidW = (await visitor.locator(".doc figure:has(video)").first().boundingBox())!.width;
    expect(Math.abs(imgW - col * 0.43)).toBeLessThan(3);
    expect(Math.abs(vidW - Math.min(520, col))).toBeLessThan(3);
    await expect(visitor.locator(".doc figure:has(video) figcaption")).toHaveText("A short demo clip");
    await expect(visitor.locator(".doc figure:has(img) figcaption")).toHaveText("The photograph, captioned");
    await expect(visitor.locator(".doc figure:has(img)")).toHaveClass(/doc-media--wrap/);
    await expect(visitor.locator(".doc figure:has(img) img")).toHaveAttribute("alt", "A sample photograph");
    await visitor.screenshot({ path: `${SHOTS}/workflow-public-1440.png`, fullPage: true });
    // published media is public, appears in the archive and the sitemap
    expect(await (await visitor.request.get("/blog/")).text()).toContain(TITLE);
    expect(await (await visitor.request.get("/sitemap.xml")).text()).toContain(`/${SLUG}/`);
  });

  await test.step("editing without publishing leaves the live page alone; Update publishes it", async () => {
    await clickRight(body().locator("p").last());
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("An unpublished afterthought.");
    await expect(saveState()).toHaveText("Saved", { timeout: 8_000 }); // autosave only, no button
    await expect(page.getByTestId("post-status")).toHaveText("Published · has unpublished changes");
    await visitor.goto(`/${SLUG}/`);
    await expect(visitor.locator(".doc")).not.toContainText("unpublished afterthought");
    await expect(visitor.locator("article h1")).toHaveText(TITLE);
    await page.getByTestId("publish-btn").click();
    await expect(page.getByTestId("notice")).toContainText("Updated.");
    await expect(page.getByTestId("post-status")).toHaveText("Published");
    await visitor.goto(`/${SLUG}/`);
    await expect(visitor.locator(".doc")).toContainText("An unpublished afterthought.");
    const kinds = await sql`select kind from post_revisions where post_id = ${postId} order by created_at`;
    expect(kinds.map((r) => r.kind)).toEqual(expect.arrayContaining(["autosave", "manual", "publish"]));
    expect(kinds.filter((r) => r.kind === "publish")).toHaveLength(2);
  });

  await test.step("Unpublish: 404, gone from /blog/, /, sitemap and its media", async () => {
    const [dr] = await sql`select draft_doc from posts where id = ${postId}`;
    const imgId = (dr!.draft_doc as { content: Array<{ type: string; attrs?: { mediaId?: string } }> }).content.find((n) => n.type === "image")!.attrs!.mediaId!;
    expect((await visitor.request.get(`/media/${imgId}/`)).status()).toBe(200);
    await expect(page.getByTestId("settings-panel")).toBeVisible();
    await page.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByTestId("post-status")).toHaveText("Draft");
    const gone = await visitor.request.get(`/${SLUG}/`);
    expect(gone.status()).toBe(404);
    for (const url of ["/blog/", "/"]) expect(await (await visitor.request.get(url)).text(), url).not.toContain(TITLE);
    expect(await (await visitor.request.get("/sitemap.xml")).text()).not.toContain(`/${SLUG}/`);
    expect((await visitor.request.get(`/media/${imgId}/`)).status()).toBe(404);
    expect(await page.getByTestId("publish-btn").innerText()).toBe("Publish");
  });

  await test.step("trash and restore from the list", async () => {
    await page.getByRole("button", { name: "Move to trash" }).click();
    await page.waitForURL(/\/admin\/posts\/\?status=trash/);
    const row = page.locator("tr", { hasText: TITLE });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("button", { name: "Delete permanently" })).toBeVisible();
    expect((await visitor.request.get(`/${SLUG}/`)).status()).toBe(404);
    await row.getByRole("button", { name: "Restore" }).click();
    await expect(page.locator("tr", { hasText: TITLE })).toHaveCount(0);
    await page.getByRole("link", { name: /^Drafts/ }).click();
    const back = page.locator("tr", { hasText: TITLE });
    await expect(back).toHaveCount(1);
    await expect(back.locator(".pl-status")).toHaveText("Draft");
    // restoring never publishes
    expect((await visitor.request.get(`/${SLUG}/`)).status()).toBe(404);
    await page.screenshot({ path: `${SHOTS}/posts-list-1440.png` });
  });

  const video0 = page.video();
  await ctx.close();
  await visitorCtx.close();
  await video0?.saveAs(`${SHOTS}/workflow.webm`);
  await sql.end();
});
