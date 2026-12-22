import { config } from "dotenv";
import postgres from "postgres";
import { expect, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";

config({ path: [".env.local", ".env"] });
export const TEST_DB = process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test";
export const connect = () => postgres(TEST_DB, { max: 2 });
export type Sql = ReturnType<typeof connect>;

export async function login(page: Page) {
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
}

export const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
export const docOf = (...texts: string[]) => ({ type: "doc", content: texts.length ? texts.map(paragraph) : [{ type: "paragraph" }] });

/** Insert a draft straight into the test DB (fast fixture) and return its id. */
export async function insertPost(sql: Sql, o: { slug: string; title: string; texts?: string[]; status?: "draft" | "published" | "trashed"; authorName?: string; publishedAt?: string }): Promise<string> {
  await sql`delete from posts where slug = ${o.slug}`;
  const doc = JSON.stringify(docOf(...(o.texts ?? ["Fixture body text."])));
  let authorId: string | null = null;
  if (o.authorName) {
    const slug = o.authorName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const [a] = await sql`insert into authors (slug, display_name) values (${slug}, ${o.authorName}) on conflict (slug) do update set display_name = excluded.display_name returning id`;
    authorId = a!.id as string;
  }
  const [p] = await sql`insert into posts (slug, title, status, draft_doc, author_id, published_at, trashed_at)
    values (${o.slug}, ${o.title}, ${o.status ?? "draft"}, ${doc}::jsonb, ${authorId}, ${o.publishedAt ?? null}, ${o.status === "trashed" ? new Date() : null}) returning id`;
  return p!.id as string;
}

export async function waitSaved(page: Page, timeout = 10_000) {
  await expect(page.getByTestId("save-state")).toHaveText("Saved", { timeout });
}
