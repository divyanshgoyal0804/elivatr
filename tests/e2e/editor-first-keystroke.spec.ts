/** Regression: Enter in the title before the Tiptap view has mounted must not drop or misplace the next keystrokes. */
import { expect, test } from "@playwright/test";
import { connect, login } from "./helpers";

const sql = connect();
test.afterAll(async () => { await sql`delete from posts where title = 'Keystroke race'`; await sql.end(); });

test("typing straight after Enter in the title lands, in order, in the body", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  const title = page.getByLabel("Title");
  await title.waitFor();
  // no waiting for the body to be visible: this is the race window
  await page.keyboard.type("Keystroke race", { delay: 0 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("Zebra first letter", { delay: 0 });
  await expect(title).toHaveValue("Keystroke race");
  await expect(page.locator(".doc-editor")).toHaveText("Zebra first letter");
});

test("Enter in the title moves DOM focus into the body synchronously (no frame in which keys still hit the title)", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new/");
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit\/$/);
  await page.locator(".doc-editor").waitFor();
  const inBody = await page.evaluate(() => {
    const t = document.getElementById("post-title")!;
    t.focus();
    t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    return document.activeElement?.classList.contains("doc-editor") ?? false; // read in the same task: no rAF has run
  });
  expect(inBody).toBe(true);
});
