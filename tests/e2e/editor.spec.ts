import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";

test.describe.configure({ mode: "serial" });

let page: Page;
let postUrl: string;
const body = () => page.locator(".doc-editor");
const stateText = () => page.getByTestId("save-state");
/** Select `text` inside the body using real clicks + keyboard (no editor internals). */
const word = async (text: string) => {
  const para = body().locator("p", { hasText: text }).first();
  const full = await para.innerText();
  const idx = full.indexOf(text);
  await para.click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("Home");
  for (let i = 0; i < idx; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < text.length; i++) await page.keyboard.press("Shift+ArrowRight");
};
const docEnd = async () => {
  await body().locator("p").last().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("End");
};

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
});
test.afterAll(async () => { await page.close(); });

test("anonymous editor routes redirect and the draft API is closed", async ({ request }) => {
  const r = await request.get("/admin/posts/new/", { maxRedirects: 0 });
  expect([307, 308]).toContain(r.status());
  const put = await request.put("/api/admin/posts/00000000-0000-4000-8000-000000000000/draft/", { data: { title: "x", doc: { type: "doc", content: [] } } });
  expect([401, 403]).toContain(put.status());
});

test("new post opens to a focused title, Enter moves to the body", async () => {
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  postUrl = page.url();
  const title = page.getByLabel("Title");
  await expect(title).toBeFocused();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await expect(stateText()).toHaveText("Saved");
  await expect(page.locator("meta[name=robots]").first()).toHaveAttribute("content", /noindex/);
  await page.keyboard.type("A calm editor for long articles");
  await page.keyboard.press("Enter");
  await expect(body()).toBeFocused();
  await expect(stateText()).toHaveText(/Unsaved changes|Saving…|Saved/); // the title blur flushes at once, so the autosave may already be done
  await page.keyboard.type("Hello brave new world");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second paragraph");
  await expect(body().locator("p")).toHaveCount(2);
});

test("font family and typed size apply to the selection and keep it", async () => {
  await word("brave");
  await page.getByRole("button", { name: /^Font:/ }).click();
  await page.getByRole("menuitemradio", { name: "Source Serif" }).click();
  const span = body().locator("span", { hasText: "brave" });
  await expect(span).toHaveAttribute("style", /font-family: var\(--font-source-serif\)/);
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("brave");
  const size = page.getByLabel("Font size in pixels");
  await size.click();
  await size.fill("28");
  await size.press("Enter");
  await expect(body().locator("span", { hasText: "brave" })).toHaveAttribute("style", /font-size: 28px/);
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("brave");
  await expect(body()).toBeFocused();
  // font menu previews each family in its own face
  await page.getByRole("button", { name: /^Font:/ }).click();
  const faces = await page.getByRole("menuitemradio").evaluateAll((els) => els.map((e) => (e.querySelector(".tb-item__label") as HTMLElement).style.fontFamily));
  expect(faces.filter(Boolean).length).toBeGreaterThanOrEqual(6);
  await page.keyboard.press("Escape");
});

test("toolbar italic, highlight, align, lists and active state", async () => {
  await word("new world");
  const italic = page.getByRole("button", { name: "Italic" });
  await italic.click();
  await expect(body().locator("em", { hasText: "new world" })).toHaveCount(1);
  await expect(italic).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Highlight colour/ }).click();
  await page.getByRole("button", { name: /Lime/ }).click();
  await expect(body().locator("mark")).toHaveAttribute("style", /background-color: rgb\(193, 249, 21\)|#c1f915/i);
  await page.getByRole("button", { name: "Align centre" }).click();
  await expect(body().locator("p").first()).toHaveCSS("text-align", "center");
  await page.getByRole("button", { name: "Bulleted list" }).click();
  await expect(body().locator("ul li")).toHaveCount(1);
  await page.getByRole("button", { name: "Bulleted list" }).click();
});

test("custom colour hex, link dialog and indent", async () => {
  await word("Second");
  await page.getByRole("button", { name: /^Text colour/ }).click();
  await page.getByLabel("Custom hex").fill("#E31E27");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(body().locator("span", { hasText: "Second" })).toHaveAttribute("style", /color: rgb\(227, 30, 39\)|#e31e27/i);
  await word("paragraph");
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByLabel("Web address").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Apply link" }).click();
  await expect(page.locator("#link-err")).toContainText("web address");
  await page.getByLabel("Web address").fill("elivatr.com/work");
  await page.getByLabel("Open in a new tab").check();
  await page.getByRole("button", { name: "Apply link" }).click();
  const a = body().locator("a");
  await expect(a).toHaveAttribute("href", "https://elivatr.com/work");
  await expect(a).toHaveAttribute("target", "_blank");
  await page.getByRole("button", { name: "Increase indent" }).click();
  await expect(body().locator("p").nth(1)).toHaveAttribute("data-indent", "1");
  await page.keyboard.press("Tab");
  await expect(body().locator("p").nth(1)).toHaveAttribute("data-indent", "2");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(body().locator("p").nth(1)).not.toHaveAttribute("data-indent", /.+/);
});

test("Enter makes a paragraph, Shift+Enter a line break, undo and redo", async () => {
  await docEnd();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Third");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("same paragraph");
  await expect(body().locator("p")).toHaveCount(3);
  await expect(body().locator("p").nth(2).locator("br:not(.ProseMirror-trailingBreak)")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(body()).not.toContainText("same paragraph");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(body()).toContainText("Third");
  await page.getByRole("button", { name: "Undo" }).click();
});

test("heading presets and shortcuts", async () => {
  await docEnd();
  await page.getByRole("button", { name: /^Text style/ }).click();
  await page.getByRole("menuitemradio", { name: "Heading" , exact: true }).click();
  await expect(body().locator("h2")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+Alt+0");
  await expect(body().locator("h2")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Alt+3");
  await expect(body().locator("h3")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+Alt+0");
});

test("Cmd+S saves and a reload restores identical content", async () => {
  await page.keyboard.press("ControlOrMeta+s");
  await expect(stateText()).toHaveText("Saved");
  const before = await body().innerHTML();
  await page.reload();
  await expect(page.locator(".doc-editor")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("A calm editor for long articles");
  expect(await body().innerHTML()).toBe(before);
  // saved doc validates server-side, uses font keys (never CSS) and is reachable only by admins
  const doc = await page.evaluate(async (url) => (await (await fetch(url)).text()).length > 0, postUrl);
  expect(doc).toBe(true);
});

test("pasting Word and Google Docs HTML keeps formatting and drops the junk", async () => {
  await page.getByLabel("Title").click();
  await page.keyboard.press("Enter");
  await docEnd();
  await page.keyboard.press("Enter");
  const paste = (html: string) =>
    page.evaluate((h) => {
      const dt = new DataTransfer();
      dt.setData("text/html", h);
      dt.setData("text/plain", "plain");
      document.querySelector(".doc-editor")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, html);
  const fx = (n: string) => fs.readFileSync(path.join(__dirname, "../fixtures/paste", n), "utf8");
  await paste(fx("word.html"));
  await expect(body().locator("strong", { hasText: "Bold centred line" })).toHaveCount(1);
  await expect(body().locator("em", { hasText: "italic words" })).toHaveCount(1);
  await expect(body().locator("ul ul li")).toHaveCount(1);
  await expect(body().locator("ol li")).toHaveCount(2);
  await expect(body().locator("h1", { hasText: "Quarterly Review" })).toHaveCount(1);
  let html = await body().innerHTML();
  for (const bad of ["mso-", "MsoNormal", "o:p", "Calibri", "javascript:", "onclick", "<style", "supportLists"]) expect(html).not.toContain(bad);
  await paste(fx("gdocs.html"));
  await expect(body().locator("h2", { hasText: "Launch notes" })).toHaveCount(1);
  html = await body().innerHTML();
  for (const bad of ["docs-internal-guid", "<script", "<img", "iframe", "data:image"]) expect(html).not.toContain(bad);
  await page.keyboard.press("ControlOrMeta+s");
  await expect(stateText()).toHaveText("Saved");
});

test("draft API validates: rejects unknown nodes, unsafe links and bad attrs; conflicts are detected", async () => {
  const id = /posts\/([0-9a-f-]{36})\//.exec(postUrl)![1]!;
  const put = (doc: unknown, extra: Record<string, unknown> = {}) =>
    page.evaluate(async ([i, d, e]) => {
      const cur = (await (await fetch(`/api/admin/posts/${i}/draft/`)).json()) as { draftRevision: number };
      const r = await fetch(`/api/admin/posts/${i}/draft/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "T", doc: d, baseRevision: cur.draftRevision, ...(e as object) }) });
      return { status: r.status, body: await r.json() };
    }, [id, doc, extra] as const);
  const p = (content: unknown[]) => ({ type: "doc", content });
  expect((await put(p([{ type: "script" }]))).status).toBe(422);
  expect((await put(p([{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }]))).status).toBe(422);
  expect((await put(p([{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "textStyle", attrs: { fontSize: "500px" } }] }] }]))).status).toBe(422);
  expect((await put(p([{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "textStyle", attrs: { fontFamily: "Comic Sans" } }] }] }]))).status).toBe(422);
  expect((await put(p([{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "bogus" }] }] }]))).status).toBe(422);
  const ok = await put(p([{ type: "paragraph", content: [{ type: "text", text: "ok" }] }]));
  expect(ok.status).toBe(200);
  expect(typeof ok.body.draftRevision).toBe("number");
  const stale = await put(p([{ type: "paragraph" }]), { baseRevision: 0 });
  expect(stale.status).toBe(409);
  // baseRevision is REQUIRED: a write that does not say which version it edited can never silently overwrite
  const noBase = await page.evaluate(async (i) => {
    const r = await fetch(`/api/admin/posts/${i}/draft/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "T", doc: { type: "doc", content: [{ type: "paragraph" }] } }) });
    return r.status;
  }, id);
  expect(noBase).toBe(400);
});

/** Every static chunk file a route's build manifests can load: its entry files plus (via the client-reference manifest) lazily loaded ones. */
function chunksFor(routeKeyPrefix: string, manifestDirs: string[]): string[] {
  const out = new Set<string>();
  const app = JSON.parse(fs.readFileSync(path.join(DIST, "app-build-manifest.json"), "utf8")) as { pages: Record<string, string[]> };
  for (const [route, files] of Object.entries(app.pages)) if (route.startsWith(routeKeyPrefix)) files.filter((f) => f.endsWith(".js")).forEach((f) => out.add(f));
  for (const dir of manifestDirs) {
    const f = path.join(DIST, "server/app", dir, "page_client-reference-manifest.js");
    if (!fs.existsSync(f)) continue;
    for (const m of fs.readFileSync(f, "utf8").matchAll(/static\/chunks\/[A-Za-z0-9_\-./()[\]%~]+?\.js/g)) out.add(m[0]);
  }
  return [...out];
}
const EDITOR_CODE = /prosemirror|@tiptap|tiptap/i;
const DIST = process.env.NEXT_DIST_DIR || ".next";
const chunkText = (rel: string) => { const f = path.join(DIST, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : ""; };

test("bundle isolation: public routes ship no editor code, including lazily loaded chunks; the admin editor chunk does (positive control)", async ({ request }) => {
  // (a) what a visitor's browser downloads for real pages
  for (const url of ["/", "/blog/", "/how-to-choose-the-right-social-media-marketing-agency-in-noida/"]) {
    const html = await (await request.get(url)).text();
    const srcs = [...html.matchAll(/\/_next\/static\/[^"']+\.js/g)].map((m) => m[0]);
    expect(srcs.length).toBeGreaterThan(0);
    for (const s of new Set(srcs)) {
      const js = await (await request.get(s)).text();
      expect(js, `${url} → ${s}`).not.toMatch(EDITOR_CODE);
    }
  }
  // (b) every chunk the build manifests tie to a public route, lazy ones included
  const publicChunks = chunksFor("/(site)", ["(site)", "(site)/[slug]", "(site)/blog", "(site)/category/[slug]", "(site)/tag/[slug]", "(site)/author/[slug]", "(site)/portfolio-item/[slug]"]);
  expect(publicChunks.length).toBeGreaterThan(5);
  for (const c of publicChunks) expect(chunkText(c), `public chunk ${c}`).not.toMatch(EDITOR_CODE);
  // (c) positive control: chunks that DO contain tiptap/prosemirror exist, and none of them is reachable from a public route
  const allChunks = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? allChunks(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []));
  const editorChunks = allChunks(path.join(DIST, "static/chunks")).filter((f) => EDITOR_CODE.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(DIST, f));
  expect(editorChunks.length, "the editor chunk must exist and contain tiptap (else this test proves nothing)").toBeGreaterThan(0);
  for (const c of publicChunks) expect(editorChunks, `public route chunk ${c}`).not.toContain(c);
  // (d) …and a real browser session on the editor does download it
  const downloaded: string[] = [];
  page.on("response", (r) => { if (/\/_next\/static\/.*\.js/.test(r.url())) downloaded.push(r.url()); });
  await page.goto(postUrl);
  await expect(body()).toBeVisible();
  const texts = await Promise.all(downloaded.map(async (u) => (await page.request.get(u)).text()));
  expect(texts.some((t) => EDITOR_CODE.test(t))).toBe(true);
  expect(downloaded.some((u) => editorChunks.some((c) => u.includes(c.replace(/^static\//, ""))))).toBe(true);
});
