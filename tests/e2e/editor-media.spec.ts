import fs from "node:fs";
import { config } from "dotenv";
import postgres from "postgres";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";

config({ path: [".env.local", ".env"] });
const sql = postgres(process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test", { max: 2 });
const SHOTS = "docs/evidence/editor";

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 10_000 });

let page: Page;
let postId = "";
const body = () => page.locator(".doc-editor");
const photo = () => body().locator('figure[data-type="image"]');
const video = () => body().locator('figure[data-type="video"]');
const toolbar = () => page.getByRole("toolbar", { name: /Photo options|Video options/ });
const pendingBadge = () => page.getByTestId("pending-uploads");
const figureOrder = async () => body().evaluate((el) => Array.from(el.children).map((c) => (c as HTMLElement).dataset.type ?? c.tagName.toLowerCase()));
const savedDoc = async () => {
  const [r] = await sql`select draft_doc from posts where id = ${postId}`;
  return r!.draft_doc as { content: Array<{ type: string; attrs?: Record<string, unknown>; content?: Array<{ text?: string }> }> };
};
const waitUploads = async () => { await expect(pendingBadge()).toHaveCount(0, { timeout: 60_000 }); };
const save = async () => {
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 15_000 });
};
const fixture = (n: string) => `tests/fixtures/${n}`;
/** Click the right-hand end of a paragraph (a floated photo may sit over its left side). */
const clickRight = (l: Locator) => l.click({ position: { x: 640, y: 6 } });
const px = async (l: Locator) => (await l.boundingBox())!;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message, e.stack?.split("\n").slice(0, 4).join(" | ")));
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  postId = page.url().match(/posts\/([0-9a-f-]{36})\//)![1]!;
  await page.getByLabel("Title").fill("Media in the editor");
  await page.keyboard.press("Enter");
  await expect(body()).toBeFocused();
});
test.afterAll(async () => { await page.close(); await sql.end(); });

test("spec 8.3: photo mid-paragraph, resize, wrap, video, reorder, caption, save, reload", async () => {
  test.setTimeout(240_000);
  const sentence1 = "The first sentence sits here.";
  await page.keyboard.type(`${sentence1} The second sentence follows along. The third one ends the thought.`);
  await page.keyboard.press("Enter");
  await page.keyboard.type("A second paragraph begins right here.");

  // caret right after sentence one (Home of the first paragraph, then walk right)
  await body().locator("p").first().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("Home");
  for (let i = 0; i < 80; i++) {
    const off = await page.evaluate(() => window.getSelection()!.anchorOffset);
    if (off === sentence1.length) break;
    await page.keyboard.press(off < sentence1.length ? "ArrowRight" : "ArrowLeft");
  }

  await page.waitForTimeout(200); // let ProseMirror pick up the DOM selection
  // insert a photo between the sentences → the paragraph splits (block layout)
  await page.getByTestId("insert-image").setInputFiles(fixture("photo-1200.png"));
  await expect(photo()).toHaveCount(1);
  await expect(pendingBadge()).toHaveAttribute("data-count", "1");
  await waitUploads();
  await expect(photo().locator("img")).toBeVisible();
  expect(await figureOrder()).toEqual(["paragraph", "image", "paragraph", "paragraph"].map((t) => (t === "paragraph" ? "p" : t)));
  await expect(body().locator("p").nth(0)).toHaveText(sentence1);
  await expect(body().locator("p").nth(1)).toContainText("The second sentence follows along.");

  // select the photo → options appear; alt warning shown
  await photo().locator("img").click();
  await expect(toolbar()).toBeVisible();
  await expect(page.getByText("Add alt text so screen-reader users")).toBeVisible();
  await toolbar().getByLabel("Alt text", { exact: true }).fill("A sample photograph");
  await expect(page.getByText("Add alt text so screen-reader users")).toHaveCount(0);

  // resize to 43% via the width input
  await toolbar().getByRole("button", { name: "Percent of column" }).click();
  const wInput = toolbar().getByLabel("Width in percent");
  await wInput.fill("43");
  await wInput.press("Enter");
  await expect(toolbar().getByTestId("media-readout")).toHaveText("43%");
  const col = await body().evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));
  const w43 = (await px(photo())).width;
  expect(Math.abs(w43 - col * 0.43)).toBeLessThan(3);

  // resize with a handle drag → live readout, then commit
  const frame = photo().locator(".doc-media__frame");
  const fb = await px(frame);
  const se = photo().locator('[data-handle="se"]');
  const sb = await px(se);
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  await page.mouse.move(sb.x - 60, sb.y - 30, { steps: 8 });
  await expect(photo().getByTestId("drag-readout")).toBeVisible();
  const liveText = await photo().getByTestId("drag-readout").innerText();
  expect(liveText).toMatch(/^\d+(\.\d)?%$/);
  expect(liveText).not.toBe("43%");
  await page.mouse.up();
  const after = await px(photo().locator(".doc-media__frame"));
  expect(after.width).toBeLessThan(fb.width - 30);
  await expect(toolbar().getByTestId("media-readout")).not.toHaveText("43%");
  // back to exactly 43%
  await wInput.fill("43");
  await wInput.press("Enter");
  await expect(toolbar().getByTestId("media-readout")).toHaveText("43%");

  // wrap: floats left with text beside it
  await toolbar().getByRole("button", { name: "Wrap text around" }).click();
  await expect(photo()).toHaveClass(/doc-media--wrap/);
  await expect(photo()).toHaveCSS("float", "left");
  const phBox = await px(photo());
  const line = await body().locator("p").nth(1).evaluate((p) => {
    const r = document.createRange();
    r.setStart(p.firstChild!, 0);
    r.setEnd(p.firstChild!, 4);
    const b = r.getBoundingClientRect();
    return { x: b.x, y: b.y };
  });
  expect(line.x).toBeGreaterThanOrEqual(phBox.x + phBox.width - 1); // the first line of text starts to the right of the float
  expect(line.y).toBeLessThan(phBox.y + phBox.height); // …and beside it, not below

  // video between paragraphs (caret at the start of the last paragraph)
  await clickRight(body().locator("p").last());
  await page.keyboard.press("Home");
  await page.waitForTimeout(200);
  await page.getByTestId("insert-video").setInputFiles(fixture("tiny.mp4"));
  await expect(video()).toHaveCount(1);
  await waitUploads();
  await expect(video().locator("video")).toBeVisible();
  const order1 = await figureOrder();
  expect(order1.indexOf("image")).toBeLessThan(order1.indexOf("video"));
  expect(order1.slice(order1.indexOf("video") + 1)).toEqual(["p"]); // text paragraph follows the video

  // video to 520 px
  await expect(toolbar()).toBeVisible();
  await toolbar().getByRole("button", { name: "Pixels", exact: true }).click();
  const vw = toolbar().getByLabel("Width in pixels");
  await vw.fill("520");
  await vw.press("Enter");
  await expect(toolbar().getByTestId("media-readout")).toContainText("520 ×");
  expect(Math.round((await px(video().locator("video"))).width)).toBe(520);
  await expect(video().locator("video")).not.toHaveAttribute("autoplay", /.*/);

  // caption on the video
  await video().getByLabel("Caption").fill("A short demo clip");
  await video().getByLabel("Caption").press("Enter");

  // drag the video above the photo with a real pointer drag; the red insertion marker is visible mid-drag
  await expect(video()).toBeVisible();
  await video().locator("video").hover();
  const grip = video().locator(".doc-media__grip");
  const gb = await px(grip);
  const target = await px(photo());
  await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
  await page.mouse.down();
  await page.mouse.move(gb.x + 40, gb.y - 40, { steps: 6 });
  await page.mouse.move(target.x + target.width / 2, target.y + 6, { steps: 14 });
  await expect(page.locator(".ProseMirror-dropcursor")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/media-drag-marker-1440.png` });
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expect.poll(figureOrder).toEqual(["p", "video", "image", "p", "p"]);

  // keyboard reorder: Alt+ArrowDown then Alt+ArrowUp
  await video().locator(".doc-media__grip").click();
  await body().focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(async () => (await figureOrder()).filter((t) => t === "image" || t === "video")).toEqual(["image", "video"]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(async () => (await figureOrder()).filter((t) => t === "image" || t === "video")).toEqual(["video", "image"]);

  await page.screenshot({ path: `${SHOTS}/media-selected-1440.png` });

  // save, reload, every attribute identical
  await save();
  const d1 = await savedDoc();
  const types = d1.content.map((n) => n.type);
  expect(types.indexOf("video")).toBeLessThan(types.indexOf("image"));
  const vNode = d1.content.find((n) => n.type === "video")!;
  const iNode = d1.content.find((n) => n.type === "image")!;
  expect(vNode.attrs).toMatchObject({ width: 520, widthUnit: "px", caption: "A short demo clip", layout: "block" });
  expect(iNode.attrs).toMatchObject({ width: 43, widthUnit: "%", wrap: true, align: "left", alt: "A sample photograph", layout: "block" });
  expect(JSON.stringify(d1)).not.toMatch(/blob:|data:|pendingId|http/);

  await page.reload();
  await expect(body()).toBeVisible();
  await expect(photo().locator("img")).toBeVisible();
  const order2 = await figureOrder();
  expect(order2.filter((t) => t === "image" || t === "video")).toEqual(["video", "image"]);
  await expect(photo()).toHaveClass(/doc-media--wrap/);
  expect(Math.round((await px(video().locator("video"))).width)).toBe(520);
  await expect(video().getByLabel("Caption")).toHaveCount(1);
  await video().locator(".doc-media__grip").click();
  await expect(video().getByLabel("Caption")).toHaveValue("A short demo clip");
  await photo().locator("img").click();
  await expect(toolbar().getByTestId("media-readout")).toHaveText("43%");
  await expect(toolbar().getByLabel("Alt text", { exact: true })).toHaveValue("A sample photograph");
  // after another save nothing drifts
  await save();
  expect(JSON.stringify((await savedDoc()).content)).toBe(JSON.stringify(d1.content));
});

test("admin can load draft media; anonymous visitors cannot", async ({ browser }) => {
  const d = await savedDoc();
  const id = d.content.find((n) => n.type === "image")!.attrs!.mediaId as string;
  expect((await page.request.get(`/media/${id}/`)).status()).toBe(200);
  const anon = await browser.newContext();
  expect((await anon.request.get(`/media/${id}/`)).status()).toBe(404);
  await anon.close();
});

test("inline layout, layout toggle back to block, and typing beside media", async () => {
  await photo().locator("img").click();
  // keyboard access: Tab from the selected media enters the options panel, Escape returns to the editor
  await body().focus();
  await page.keyboard.press("Tab");
  await expect(toolbar().getByLabel(/^Width in/)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(body()).toBeFocused();
  await toolbar().getByRole("button", { name: "Inline with text" }).click();
  await expect(body().locator('span[data-type="inlineImage"]')).toHaveCount(1);
  await expect(photo()).toHaveCount(0);
  await expect(body().locator("p", { has: page.locator('span[data-type="inlineImage"]') })).toHaveCount(1);
  await toolbar().getByRole("button", { name: "Standalone (own line)" }).click();
  await expect(photo()).toHaveCount(1);
  await expect(body().locator('span[data-type="inlineImage"]')).toHaveCount(0);
  // Enter on a selected block media creates a paragraph after it and puts the caret there
  await body().focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("typed right after the photo");
  await expect(body().locator("p", { hasText: "typed right after the photo" })).toHaveCount(1);
});

test("paste and drop of files insert uploads at the right place", async () => {
  test.setTimeout(120_000);
  const b64 = fs.readFileSync(fixture("tiny.png")).toString("base64");
  const before = await photo().count();
  await clickRight(body().locator("p").last());
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "pasted.png", { type: "image/png" }));
    document.querySelector(".doc-editor")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, b64);
  await expect(photo()).toHaveCount(before + 1);
  await waitUploads();

  // drop onto the first paragraph's text → inserted there
  const first = await px(body().locator("p").first());
  await page.evaluate(({ data, x, y }) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "dropped.png", { type: "image/png" }));
    document.querySelector(".doc-editor")!.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, { data: b64, x: first.x + 40, y: first.y + first.height / 2 });
  await expect(photo()).toHaveCount(before + 2);
  await waitUploads();
  const order = await figureOrder();
  expect(order.slice(0, 3)).toEqual(["p", "image", "p"]); // dropped mid-text → the first paragraph was split around the new photo
  await expect(body().locator("p").first()).not.toHaveText("The first sentence sits here.");
  await save();
});

test("cancel an upload, and a spoofed file fails with Retry without losing the draft", async () => {
  test.setTimeout(120_000);
  await clickRight(body().locator("p").last());
  await page.keyboard.press("End");
  await page.keyboard.type(" Draft text that must survive.");
  const count0 = await photo().count();

  // hold the storage PUT so the upload stays in flight
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const matcher = (u: URL) => u.port === "9000" && u.pathname.includes("/uploads/");
  const holder = async (route: import("@playwright/test").Route) => { await gate; await route.abort().catch(() => undefined); };
  await page.route(matcher, holder);
  await page.getByTestId("insert-image").setInputFiles(fixture("tiny.png"));
  await expect(photo()).toHaveCount(count0 + 1);
  await expect(pendingBadge()).toHaveAttribute("data-count", "1");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  // pending nodes are never saved
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 15_000 });
  expect((await savedDoc()).content.filter((n) => n.type === "image")).toHaveLength(count0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(photo()).toHaveCount(count0);
  await expect(pendingBadge()).toHaveCount(0);
  release();
  await page.unroute(matcher, holder);

  // spoofed: text pretending to be a PNG → verification fails → error + Retry
  await page.getByTestId("insert-image").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("this is not really a png file at all") });
  await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(pendingBadge()).toHaveAttribute("data-count", "1"); // failed uploads still block publishing
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 30_000 });
  await expect(body()).toContainText("Draft text that must survive.");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 15_000 });
  const d = await savedDoc();
  expect(JSON.stringify(d)).toContain("Draft text that must survive.");
  expect(d.content.filter((n) => n.type === "image")).toHaveLength(count0);
  await page.getByRole("button", { name: "Remove" }).first().click();
  await expect(pendingBadge()).toHaveCount(0);
});

test("evidence + 390px toolbar: clean doc, labels visible, Photo reachable, More menu", async () => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  await page.getByLabel("Title").fill("A clean evidence post");
  await page.keyboard.press("Enter");
  await expect(body()).toBeFocused();
  await page.keyboard.type("A short paragraph that introduces the photograph below it.");
  await page.keyboard.press("Enter");
  await page.getByTestId("insert-image").setInputFiles(fixture("photo-1200.png"));
  await waitUploads();
  await photo().locator("img").click({ position: { x: 90, y: 60 } });
  await toolbar().getByLabel("Alt text", { exact: true }).fill("A sample photograph");
  await page.screenshot({ path: `${SHOTS}/media-selected-photo-1440.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  // Font label visible in the (More) toolbar; Photo reachable in the primary row
  const tb = page.getByRole("toolbar", { name: "Formatting" });
  await expect(tb.getByRole("button", { name: /^Text style:/ })).toContainText(/\w+/);
  await expect(tb.getByRole("button", { name: "Photo" })).toBeVisible();
  await expect(tb.getByRole("button", { name: "Video" })).toBeVisible();
  await expect(tb.getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(tb.getByRole("button", { name: /^Font:/ })).toBeHidden();
  await expect(tb.getByRole("button", { name: "More tools" })).toHaveAttribute("aria-expanded", "false");
  await tb.getByRole("button", { name: "More tools" }).click();
  await expect(tb.getByRole("button", { name: "More tools" })).toHaveAttribute("aria-expanded", "true");
  await expect(tb.getByRole("button", { name: /^Font:/ })).toContainText("Default font");
  await expect(tb.getByRole("button", { name: "Align left" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/more-open-390.png` });
  await tb.getByRole("button", { name: "More tools" }).click();
  await expect(tb.getByRole("button", { name: /^Font:/ })).toBeHidden();

  await photo().locator("img").click({ position: { x: 90, y: 60 } });
  await expect(toolbar()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/media-selected-390.png` });
});
