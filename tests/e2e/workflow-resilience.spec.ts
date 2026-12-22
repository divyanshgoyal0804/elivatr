/** Autosave under stress: conflicts, expired session, offline, page unload, browser copy, failed uploads, access control. */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";
import { connect, docOf, insertPost, login, waitSaved } from "./helpers";

const sql = connect();
test.describe.configure({ mode: "serial", timeout: 120_000 });
test.use({ actionTimeout: 15_000 });
test.afterAll(async () => { await sql.end(); });

let ctx: BrowserContext;
let main: Page;
test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  main = await ctx.newPage();
  await login(main);
});
test.afterAll(async () => { await ctx.close(); });

const draftText = async (id: string) => JSON.stringify((await sql`select draft_doc from posts where id = ${id}`)[0]!.draft_doc);
const open = async (page: Page, id: string) => {
  await page.goto(`/admin/posts/${id}/edit/`);
  await expect(page.locator(".doc-editor")).toBeVisible();
};
const typeAtEnd = async (page: Page, text: string) => {
  await page.locator(".doc-editor p").last().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("End");
  await page.keyboard.type(text);
};

test("two tabs: stale autosave → conflict dialog; nothing is lost; copy, load latest and keep mine all work", async () => {
  const id = await insertPost(sql, { slug: "e2e-conflict", title: "Conflict", texts: ["Start."] });
  const b = await ctx.newPage();
  await open(main, id);
  await open(b, id);
  await typeAtEnd(main, " Alpha from tab A.");
  await waitSaved(main);
  await typeAtEnd(b, " Bravo from tab B.");
  const dialog = b.getByTestId("conflict-dialog");
  await expect(dialog).toBeVisible({ timeout: 8_000 });
  await expect(b.getByTestId("save-state")).toHaveText(/Conflict/);
  await expect(b.locator(".doc-editor")).toContainText("Bravo from tab B."); // local text untouched
  expect(await draftText(id)).not.toContain("Bravo");
  await expect(dialog.getByRole("button", { name: "Load latest" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep mine (overwrite)" })).toBeVisible();
  // Copy my version
  await dialog.getByRole("button", { name: "Copy my version" }).click();
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await b.evaluate(() => navigator.clipboard.readText())).toContain("Bravo from tab B.");
  await expect(dialog).toBeVisible();
  // Load latest keeps a backup of the local text
  await dialog.getByRole("button", { name: "Load latest" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(b.locator(".doc-editor")).toContainText("Alpha from tab A.");
  await expect(b.locator(".doc-editor")).not.toContainText("Bravo");
  expect(await b.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("elivatr:backup:")).map(([, v]) => v).join(""))).toContain("Bravo from tab B.");
  await waitSaved(b);
  // B continues normally from the adopted revision
  await typeAtEnd(b, " Charlie.");
  await waitSaved(b);
  expect(await draftText(id)).toContain("Charlie.");
  // now A is stale: Keep mine overwrites
  await typeAtEnd(main, " Delta from A.");
  await expect(main.getByTestId("conflict-dialog")).toBeVisible({ timeout: 8_000 });
  await main.getByRole("button", { name: "Keep mine (overwrite)" }).click();
  await waitSaved(main);
  const final = await draftText(id);
  expect(final).toContain("Delta from A.");
  expect(final).not.toContain("Charlie.");
  await b.close();
});

test("expired session: banner + browser copy retained; sign in again in a new tab; it saves on its own", async () => {
  const id = await insertPost(sql, { slug: "e2e-expired", title: "Expired", texts: ["Before expiry."] });
  await open(main, id);
  await typeAtEnd(main, " Typed while signed in.");
  await waitSaved(main);
  await ctx.clearCookies();
  await typeAtEnd(main, " Typed after the session died.");
  const banner = main.getByTestId("signedout-banner");
  await expect(banner).toBeVisible({ timeout: 10_000 });
  await expect(main.getByTestId("save-state")).toHaveText(/Signed out/);
  const link = banner.getByRole("link", { name: "Sign in again" });
  await expect(link).toHaveAttribute("href", "/admin/login/");
  await expect(link).toHaveAttribute("target", "_blank");
  expect(await draftText(id)).not.toContain("after the session died");
  expect(await main.evaluate((i) => Object.entries(localStorage).filter(([k]) => k.startsWith(`elivatr:draft:${i}:`)).map(([, v]) => v).join(""), id)).toContain("after the session died");
  await expect(main.locator(".doc-editor")).toContainText("after the session died");
  // keep typing while signed out: still nothing discarded
  await typeAtEnd(main, " And more.");
  // sign in again in another tab of the same browser
  const other = await ctx.newPage();
  await login(other);
  await other.close();
  await main.bringToFront();
  await main.evaluate(() => window.dispatchEvent(new Event("focus")));
  await waitSaved(main, 20_000);
  await expect(banner).toHaveCount(0);
  const saved = await draftText(id);
  expect(saved).toContain("after the session died");
  expect(saved).toContain("And more.");
});

test("offline: 'Offline — retrying', then it saves by itself when the network returns", async () => {
  const id = await insertPost(sql, { slug: "e2e-offline", title: "Offline", texts: ["Online text."] });
  await open(main, id);
  await ctx.setOffline(true);
  await typeAtEnd(main, " Written offline.");
  await expect(main.getByTestId("save-state")).toHaveText("Offline — retrying", { timeout: 10_000 });
  expect(await draftText(id)).not.toContain("Written offline");
  await ctx.setOffline(false);
  await waitSaved(main, 15_000);
  expect(await draftText(id)).toContain("Written offline.");
});

test("leaving the page right after typing still saves (flush on page hide)", async () => {
  const id = await insertPost(sql, { slug: "e2e-beacon", title: "Beacon", texts: ["Before leaving."] });
  await open(main, id);
  await typeAtEnd(main, " Typed just before leaving.");
  await main.goto("/admin/posts/"); // well inside the 1.5s debounce
  await expect.poll(() => draftText(id), { timeout: 8_000 }).toContain("Typed just before leaving.");
});

test("a browser copy newer than the server draft is offered on load and restores", async () => {
  const id = await insertPost(sql, { slug: "e2e-local", title: "Local copy", texts: ["Server text."] });
  await open(main, id);
  await main.evaluate(async (i) => {
    const cur = (await (await fetch(`/api/admin/posts/${i}/draft/`)).json()) as { draftRevision: number; settings: unknown };
    localStorage.setItem(`elivatr:draft:${i}:${cur.draftRevision}`, JSON.stringify({ base: cur.draftRevision, at: Date.now() + 5000, title: "Local copy", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Recovered from this browser." }] }] }, settings: cur.settings }));
  }, id);
  await main.reload();
  const banner = main.getByTestId("local-copy-banner");
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Restore my changes" }).click();
  await expect(main.locator(".doc-editor")).toContainText("Recovered from this browser.");
  await waitSaved(main);
  expect(await draftText(id)).toContain("Recovered from this browser.");
});

test("failed upload keeps the draft, blocks Publish with a reason, and Publish returns once removed", async () => {
  const id = await insertPost(sql, { slug: "e2e-failed-upload", title: "Failed upload", texts: ["Text that must survive."] });
  await open(main, id);
  await main.getByTestId("insert-image").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not a png at all") });
  await expect(main.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 30_000 });
  const publish = main.getByTestId("publish-btn");
  await expect(publish).toHaveAttribute("aria-disabled", "true");
  await expect(publish).toHaveAttribute("title", /1 upload still in progress/);
  await publish.click({ force: true }); // aria-disabled: must be a no-op
  await expect(main.getByTestId("post-status")).toHaveText("Draft");
  await waitSaved(main);
  expect(await draftText(id)).toContain("Text that must survive.");
  await main.getByRole("button", { name: "Remove" }).first().click();
  await expect(publish).toHaveAttribute("aria-disabled", "false");
});

test("Tab-trap hint appears while the editor has focus", async () => {
  const id = await insertPost(sql, { slug: "e2e-hint", title: "Hint", texts: ["Hello."] });
  await open(main, id);
  const hint = main.getByTestId("tab-hint");
  await expect(hint).toBeHidden();
  await main.locator(".doc-editor p").first().click();
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("Esc");
  await expect(hint).toContainText("Tab");
  await main.getByLabel("Title").focus();
  await expect(hint).toBeHidden();
});

test("anonymous visitors cannot reach preview, admin APIs, drafts or draft media (§8.4)", async ({ browser }) => {
  const id = await insertPost(sql, { slug: "e2e-anon", title: "Anon", texts: ["Secret draft text."] });
  const anon = await browser.newContext();
  const r = anon.request;
  const preview = await r.get(`/admin/posts/${id}/preview/`, { maxRedirects: 0 });
  expect([307, 308]).toContain(preview.status());
  expect(preview.headers()["location"]).toContain("/admin/login/");
  for (const [method, url] of [
    ["get", `/api/admin/posts/${id}/draft/`],
    ["get", `/api/admin/posts/${id}/revisions/`],
    ["get", `/api/admin/taxonomy/`],
    ["get", `/api/admin/posts/`],
    ["post", `/api/admin/posts/${id}/publish/`],
    ["post", `/api/admin/posts/${id}/trash/`],
    ["post", `/api/admin/posts/${id}/delete/`],
    ["put", `/api/admin/posts/${id}/draft/`],
  ] as const) {
    const res = await r[method](url, { data: { title: "x", doc: { type: "doc", content: [] }, baseRevision: 0 } });
    expect([401, 403], `${method} ${url}`).toContain(res.status());
    expect(await res.text()).not.toContain("Secret draft text");
  }
  expect((await r.get(`/anon-nothing/`)).status()).toBe(404);
  expect((await r.get(`/e2e-anon/`)).status()).toBe(404);
  await anon.close();
  void ADMIN; void docOf;
});
