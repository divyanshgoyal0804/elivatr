import { expect, test } from "@playwright/test";
import { ADMIN } from "./global-setup";

test("Cmd+S during an in-flight autosave while typing: serialised, ends Saved, never a conflict", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);

  // Hold every draft PUT for 700 ms so an autosave is reliably still in flight when Cmd+S arrives.
  const puts: { base: number; manual: boolean; start: number; end: number }[] = [];
  let active = 0;
  let maxActive = 0;
  await page.route("**/api/admin/posts/*/draft/", async (route) => {
    const req = route.request();
    if (req.method() !== "PUT") return route.continue();
    const j = req.postDataJSON() as { baseRevision: number; manual?: boolean };
    const rec = { base: j.baseRevision, manual: !!j.manual, start: Date.now(), end: 0 };
    puts.push(rec);
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 700));
    try {
      await route.continue();
    } finally {
      active--;
      rec.end = Date.now();
    }
  });

  await page.getByLabel("Title").fill("Serialised saves");
  await page.keyboard.press("Enter");
  const body = page.locator(".doc-editor");
  await expect(body).toBeFocused();
  // type continuously (≈ 8 s) ; autosave fires 1.5 s after the first pause in typing, so also pause once to start one
  await page.keyboard.type("First burst of text before an autosave. ", { delay: 20 });
  await expect.poll(() => puts.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  // an autosave is in flight right now: keep typing and press Cmd+S
  await page.keyboard.type("typing while the autosave is in flight ", { delay: 20 });
  await page.keyboard.press("ControlOrMeta+s");
  await page.keyboard.type("and a little more after the shortcut. ", { delay: 20 });
  await page.keyboard.press("ControlOrMeta+s");

  const state = page.getByTestId("save-state");
  await expect(state).toHaveText("Saved", { timeout: 20_000 });
  await expect(state).not.toContainText("Conflict");
  await expect(page.getByText("Conflict", { exact: false })).toHaveCount(0);
  expect(maxActive, "never two draft requests in flight at once").toBe(1);
  // each request is based on the revision returned by the previous one
  const bases = puts.map((p) => p.base);
  expect(bases).toEqual([...bases].sort((a, b) => a - b));
  expect(new Set(bases).size).toBe(bases.length);
  expect(puts.some((p) => p.manual)).toBe(true);
  // nothing was lost
  await page.reload();
  await expect(page.locator(".doc-editor")).toContainText("and a little more after the shortcut.");
});

test("a save whose reply is lost (server applied it) is not reported as a conflict on retry", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  let lost = 0;
  await page.route("**/api/admin/posts/*/draft/", async (route) => {
    if (route.request().method() !== "PUT" || lost >= 1) return route.continue();
    lost++;
    await route.fetch(); // the server applies the write…
    await route.abort("connectionreset"); // …but the browser never sees the reply
  });
  await page.getByLabel("Title").fill("Lost reply");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Text whose first save reply is lost.");
  const state = page.getByTestId("save-state");
  await expect(state).toHaveText("Saved", { timeout: 30_000 });
  expect(lost).toBe(1);
  await expect(page.getByText("Conflict", { exact: false })).toHaveCount(0);
});

test("Cmd+S works while the caret is in a media caption (its keydown handler stops propagation)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  await page.getByLabel("Title").fill("Caption shortcut");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Text before the photo.");
  await page.keyboard.press("Enter");
  await page.getByTestId("insert-image").setInputFiles("tests/fixtures/photo-1200.png");
  const fig = page.locator('.doc-editor figure[data-type="image"]');
  await expect(page.getByTestId("pending-uploads")).toHaveCount(0, { timeout: 60_000 });
  await fig.locator("img").click();
  const caption = fig.getByLabel("Caption");
  await caption.fill("A caption typed in the field");
  await expect(caption).toBeFocused();
  const manual = page.waitForRequest((r) => r.method() === "PUT" && r.url().includes("/draft/") && /"manual":true/.test(r.postData() ?? ""), { timeout: 10_000 });
  await page.keyboard.press("ControlOrMeta+s");
  await manual;
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout: 15_000 });
});
