import { expect, test, type Page } from "@playwright/test";

const MAILPIT = "http://localhost:8025/api/v1";
const SINK = "test-sink@example.test";
const MIN_WAIT = 7300; // > FORM_MIN_FILL_MS (7000, playwright.config.ts) of the signed token

test.describe.configure({ mode: "serial" });

type Msg = { ID: string; Subject: string; To: { Address: string }[] };
async function mailFor(request: import("@playwright/test").APIRequestContext, marker: string): Promise<Msg[]> {
  const r = await request.get(`${MAILPIT}/search`, { params: { query: marker } });
  return ((await r.json()) as { messages: Msg[] }).messages ?? [];
}

async function fillContact(page: Page, name: string, extra: Partial<{ message: string }> = {}) {
  await page.getByLabel("Your Name").fill(name);
  await page.getByLabel("Your Company").fill("Acme Studio");
  await page.getByLabel("Your Phone").fill("+91 9310 766 684");
  await page.getByLabel("Your Email").fill("client@example.test");
  await page.getByLabel("Packaging Design").check();
  await page.getByLabel("SEO").check();
  await page.getByLabel("Budget Range For The Project").fill("₹50,000");
  await page.getByLabel("Website/Social Media Link").fill("https://example.test");
  await page.getByLabel("Tell Us About The Project").fill(extra.message ?? "Please quote a packaging project.");
}

test("contact: valid submit delivers exactly one mail to CONTACT_TO with the field values", async ({ page, request }) => {
  const marker = `Marker${Date.now()}A`;
  await page.goto("/contact/");
  await fillContact(page, marker);
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".pf-status [data-status=success]")).toContainText("Thank you");
  await expect.poll(async () => (await mailFor(request, marker)).length).toBe(1);
  const [m] = await mailFor(request, marker);
  expect(m!.To.map((t) => t.Address)).toEqual([SINK]);
  const body = (await (await request.get(`${MAILPIT}/message/${m!.ID}`)).json()) as { Text: string };
  for (const v of [marker, "Acme Studio", "+91 9310 766 684", "client@example.test", "Packaging Design", "SEO", "₹50,000", "https://example.test", "Please quote a packaging project."]) expect(body.Text).toContain(v);
});

test("contact: honeypot filled → no mail, neutral response", async ({ page, request }) => {
  const marker = `Marker${Date.now()}B`;
  await page.goto("/contact/");
  await fillContact(page, marker);
  await page.locator('input[name="hp_confirm"]').evaluate((e) => ((e as HTMLInputElement).value = "http://spam.test"));
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".pf-status [data-status=success]")).toContainText("Thank you");
  await page.waitForTimeout(1200);
  expect(await mailFor(request, marker)).toHaveLength(0);
});

test("contact: too-fast submit is rejected, then succeeds after waiting (same token)", async ({ page, request }) => {
  const marker = `Marker${Date.now()}C`;
  await page.goto("/contact/");
  // Fill and submit inside one synchronous page task so only the page load itself counts against the (7 s) window.
  await page.evaluate((m) => {
    const set = (label: string, v: string) => { const el = [...document.querySelectorAll("label")].find((l) => l.textContent?.trim().startsWith(label)); const c = (el?.control ?? document.getElementById(el?.htmlFor ?? "")) as HTMLInputElement | HTMLTextAreaElement | null; if (!c) throw new Error(label); const proto = c instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(c, v); c.dispatchEvent(new Event("input", { bubbles: true })); };
    set("Your Name", m); set("Your Company", "Acme Studio"); set("Your Phone", "+91 9310 766 684"); set("Your Email", "client@example.test");
    set("Budget Range", "50000"); set("Website/Social", "https://example.test"); set("Tell Us About", "Please quote a packaging project.");
    (document.querySelector('form button[type="submit"], form input[type="submit"]') as HTMLElement).click();
  }, marker);
  await expect(page.locator(".pf-status [data-status=error]")).toContainText("too quickly");
  await page.waitForTimeout(500);
  expect(await mailFor(request, marker)).toHaveLength(0);
  // values survive the rejection
  await expect(page.getByLabel("Your Name")).toHaveValue(marker);
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".pf-status [data-status=success]")).toContainText("Thank you");
  await expect.poll(async () => (await mailFor(request, marker)).length).toBe(1);
});

test("contact: field errors are described and focus moves to the first invalid field", async ({ page }) => {
  await page.goto("/contact/");
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  const name = page.getByLabel("Your Name");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();
  const id = await name.getAttribute("aria-describedby");
  await expect(page.locator(`#${id}`)).toHaveText(/required/i);
  await expect(page.getByLabel("Your Email")).toHaveAttribute("aria-invalid", "true");
});

test("contact: works without JavaScript", async ({ browser, request }) => {
  const marker = `Marker${Date.now()}D`;
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/contact/");
  await fillContact(page, marker);
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".pf-status [data-status=success]")).toContainText("Thank you");
  await expect.poll(async () => (await mailFor(request, marker)).length).toBe(1);
  await ctx.close();
});

test("status regions: errors in role=alert (not nested in a polite live region), success in role=status", async ({ page }) => {
  await page.goto("/contact/");
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator('.pf-status[role="alert"] p[data-status=error]')).toBeVisible();
  expect(await page.locator('.pf-status[role="alert"]').getAttribute("aria-live")).toBeNull();
  await expect(page.locator('.pf-status[role="status"]')).toHaveCount(1);
});

test("contact: required fields match the live form (name, phone, email, message)", async ({ page }) => {
  await page.goto("/contact/");
  for (const [label, req] of [["Your Name", true], ["Your Company", false], ["Your Phone", true], ["Your Email", true], ["Budget Range For The Project", false], ["Website/Social Media Link", false], ["Tell Us About The Project", true]] as const) {
    expect(await page.getByLabel(label).evaluate((e) => (e as HTMLInputElement).required), label).toBe(req);
  }
  await page.goto("/career/");
  for (const [label, req] of [["Your Name", true], ["Your E-mail", true], ["Phone Number", true], ["Job Profile", true], ["Upload Resume:", false]] as const) {
    expect(await page.getByLabel(label).evaluate((e) => (e as HTMLInputElement).required), label).toBe(req);
  }
});

test("contact: a successful form can be sent again from the same page (fresh token), a replayed token is refused", async ({ page, request }) => {
  const marker = `Marker${Date.now()}R`;
  await page.goto("/contact/");
  await fillContact(page, marker);
  const token = await page.locator('input[name="form_token"]').inputValue();
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".pf-status [data-status=success]")).toBeVisible();
  await expect.poll(async () => (await mailFor(request, marker)).length).toBe(1);
  expect(await page.locator('input[name="form_token"]').inputValue()).not.toBe(token);
  // replay: put the already-used token back and submit again
  await fillContact(page, marker);
  await page.locator('input[name="form_token"]').evaluate((e, t) => ((e as HTMLInputElement).value = t), token);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.locator(".pf-status [data-status=error]")).toContainText("expired");
  await page.waitForTimeout(800);
  expect(await mailFor(request, marker)).toHaveLength(1);
});

test("honeypot field is invisible to people and assistive tech", async ({ page }) => {
  await page.goto("/contact/");
  const hp = page.locator('input[name="hp_confirm"]');
  await expect(hp).toHaveAttribute("tabindex", "-1");
  await expect(page.locator(".pf-hp")).toHaveAttribute("aria-hidden", "true");
  const box = await page.locator(".pf-hp").boundingBox();
  expect(box!.x + box!.width).toBeLessThan(0);
});

test("career: unset CAREER_TO → honest failure, no fallback recipient", async ({ page, request }) => {
  const marker = `Marker${Date.now()}E`;
  await page.goto("/career/");
  await page.getByLabel("Your Name").fill(marker);
  await page.getByLabel("Your E-mail").fill("cand@example.test");
  await page.getByLabel("Phone Number").fill("9310766684");
  await page.getByLabel("Job Profile").fill("Graphic designer");
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "submit" }).click();
  await expect(page.locator(".pf-status [data-status=error]")).toContainText("not available");
  await page.waitForTimeout(800);
  expect(await mailFor(request, marker)).toHaveLength(0);
  await expect(page.getByLabel("Your Name")).toHaveValue(marker);
});

test("career: rejects a spoofed resume file", async ({ page }) => {
  await page.goto("/career/");
  await page.getByLabel("Your Name").fill("Cand");
  await page.getByLabel("Your E-mail").fill("cand@example.test");
  await page.getByLabel("Phone Number").fill("9310766684");
  await page.getByLabel("Job Profile").fill("Designer");
  await page.getByLabel("Upload Resume:").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("not really a pdf") });
  await page.waitForTimeout(MIN_WAIT);
  await page.getByRole("button", { name: "submit" }).click();
  await expect(page.getByLabel("Upload Resume:")).toHaveAttribute("aria-invalid", "true");
});

test("career: a valid CV goes straight to storage (presigned PUT), not through the server action", async ({ page }) => {
  await page.goto("/career/");
  await page.getByLabel("Your Name").fill("Cand");
  await page.getByLabel("Your E-mail").fill("cand@example.test");
  await page.getByLabel("Phone Number").fill("9310766684");
  await page.getByLabel("Job Profile").fill("Designer");
  await page.getByLabel("Upload Resume:").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% resume body") });
  await page.waitForTimeout(MIN_WAIT);
  const presign = page.waitForResponse((r) => r.url().includes("/api/career/resume/") && r.request().method() === "POST");
  const put = page.waitForResponse((r) => r.request().method() === "PUT" && /\/career\//.test(r.url()));
  const action = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/career/") && !!r.headers()["next-action"]);
  await page.getByRole("button", { name: "submit" }).click();
  const pj = (await (await presign).json()) as { key: string };
  expect(pj.key).toMatch(/^career\/[0-9a-f]+\/[0-9a-f-]{36}\.pdf$/);
  expect((await put).ok()).toBe(true);
  // the action request carries text fields only (no file part)
  expect((await action).postData() ?? "").not.toContain("%PDF");
  // CAREER_TO is unset in e2e, so delivery honestly fails, but the CV itself was accepted (no resume field error)
  await expect(page.locator(".pf-status [data-status=error]")).toContainText("not available");
  await expect(page.getByLabel("Upload Resume:")).not.toHaveAttribute("aria-invalid", "true");
});

test("career: the presign endpoint is gated by a signed token, type and size", async ({ page, request }) => {
  await page.goto("/career/");
  const token = await page.locator('input[name="form_token"]').inputValue();
  const post = (data: object) => request.post("/api/career/resume/", { data });
  expect((await post({ token: "junk", filename: "cv.pdf", bytes: 100 })).status()).toBe(400);
  expect((await post({ token: token.replace(/^career/, "contact"), filename: "cv.pdf", bytes: 100 })).status()).toBe(400);
  expect((await post({ token, filename: "cv.exe", bytes: 100 })).status()).toBe(422);
  expect((await post({ token, filename: "cv.pdf", bytes: 5 * 1024 * 1024 + 1 })).status()).toBe(422);
  expect((await post({ token, filename: "cv.pdf", bytes: 100, hp_confirm: "bot" })).status()).toBe(400);
  expect((await request.post("/api/career/resume/", { form: { token } })).status()).toBe(415);
  const ok = await post({ token, filename: "cv.pdf", bytes: 100 });
  expect(ok.status()).toBe(200);
  expect(ok.headers()["cache-control"]).toBe("no-store");
  expect(((await ok.json()) as { key: string }).key).toMatch(/^career\//);
});
