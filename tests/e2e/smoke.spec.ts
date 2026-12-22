import { expect, test } from "@playwright/test";

test("home route returns 200", async ({ request }) => {
  const res = await request.get("/");
  expect(res.status()).toBe(200);
});
