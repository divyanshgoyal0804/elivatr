/**
 * Integration (isolated elivatr_test DB): every lifecycle function that changes what is public MUST revalidate.
 * `next/cache` is mocked, so the test records exactly which tags/paths get invalidated.
 */
import path from "node:path";
import { config } from "dotenv";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<["tag" | "path", string]> = [];
vi.mock("next/cache", () => ({
  revalidateTag: (t: string) => calls.push(["tag", t]),
  revalidatePath: (p: string) => calls.push(["path", p]),
  unstable_cache: <T,>(fn: T) => fn,
}));

config({ path: [".env.local", ".env"] });
const TEST_URL = process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test";
process.env.DATABASE_URL = TEST_URL;

type Mods = {
  db: typeof import("@/lib/db/client");
  schema: typeof import("@/lib/db/schema");
  pub: typeof import("@/lib/posts/publish");
};
let m: Mods;
const ids: string[] = [];

async function newPost(slug: string, title = "Revalidate me") {
  const [p] = await m.db.getDb().insert(m.schema.posts).values({ slug, title, status: "draft", draftDoc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Body text of the test post." }] }] } }).returning({ id: m.schema.posts.id });
  ids.push(p!.id);
  return p!.id;
}
const scopeHas = (slug: string) => {
  expect(calls).toContainEqual(["tag", "posts"]);
  expect(calls).toContainEqual(["tag", "sitemap"]);
  expect(calls).toContainEqual(["tag", `post:${slug}`]);
  expect(calls).toContainEqual(["path", "/"]);
  expect(calls).toContainEqual(["path", "/blog/"]);
  expect(calls).toContainEqual(["path", `/${slug}/`]);
};

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  m = { db: await import("@/lib/db/client"), schema: await import("@/lib/db/schema"), pub: await import("@/lib/posts/publish") };
  await migrate(m.db.getDb(), { migrationsFolder: path.resolve("drizzle") });
});
beforeEach(() => { calls.length = 0; });
afterAll(async () => {
  const { inArray } = await import("drizzle-orm");
  if (ids.length) await m.db.getDb().delete(m.schema.posts).where(inArray(m.schema.posts.id, ids));
  await m.db.closeDb();
});

describe("publish / unpublish / trash always revalidate", () => {
  it("publishPost revalidates article, archives, home and sitemap", async () => {
    const id = await newPost("rv-unit-publish");
    await m.pub.publishPost(id);
    scopeHas("rv-unit-publish");
  });
  it("unpublishPost revalidates the page that was live", async () => {
    const id = await newPost("rv-unit-unpublish");
    await m.pub.publishPost(id);
    calls.length = 0;
    await m.pub.unpublishPost(id);
    scopeHas("rv-unit-unpublish");
  });
  it("trashPost revalidates the live page; restorePost brings it back as a draft", async () => {
    const id = await newPost("rv-unit-trash");
    await m.pub.publishPost(id);
    calls.length = 0;
    await m.pub.trashPost(id);
    scopeHas("rv-unit-trash");
    await m.pub.restorePost(id);
    const [row] = await m.db.getDb().select().from(m.schema.posts).where((await import("drizzle-orm")).eq(m.schema.posts.id, id));
    expect(row).toMatchObject({ status: "draft", publishedRevisionId: null });
  });
  it("renaming a published post revalidates BOTH slugs and leaves a redirect", async () => {
    const { eq } = await import("drizzle-orm");
    const id = await newPost("rv-unit-old");
    await m.pub.publishPost(id);
    await m.db.getDb().update(m.schema.posts).set({ draftSlug: "rv-unit-new" }).where(eq(m.schema.posts.id, id));
    calls.length = 0;
    const res = await m.pub.publishPostDetailed(id);
    expect(res).toMatchObject({ slug: "rv-unit-new", previousSlug: "rv-unit-old" });
    scopeHas("rv-unit-new");
    expect(calls).toContainEqual(["path", "/rv-unit-old/"]);
    const [r] = await m.db.getDb().select().from(m.schema.redirects).where(eq(m.schema.redirects.fromSlug, "rv-unit-old"));
    expect(r?.toSlug).toBe("rv-unit-new");
    await m.db.getDb().delete(m.schema.redirects).where(eq(m.schema.redirects.fromSlug, "rv-unit-old"));
  });
  it("publishing keeps an explicit/imported date, otherwise stamps now", async () => {
    const { eq } = await import("drizzle-orm");
    const id = await newPost("rv-unit-date");
    const d = new Date("2024-03-05T10:00:00Z");
    await m.db.getDb().update(m.schema.posts).set({ draftPublishedAt: d }).where(eq(m.schema.posts.id, id));
    await m.pub.publishPost(id);
    const [a] = await m.db.getDb().select().from(m.schema.posts).where(eq(m.schema.posts.id, id));
    expect(a!.publishedAt!.toISOString()).toBe(d.toISOString());
    await m.pub.publishPost(id); // update keeps it
    const [b] = await m.db.getDb().select().from(m.schema.posts).where(eq(m.schema.posts.id, id));
    expect(b!.publishedAt!.toISOString()).toBe(d.toISOString());
    expect(b!.excerpt).toBe("Body text of the test post."); // default excerpt filled from the first paragraph
  });
  it("refuses to publish while a referenced image is not ready (doc, cover)", async () => {
    const { eq } = await import("drizzle-orm");
    const id = await newPost("rv-unit-media");
    const [pend] = await m.db.getDb().insert(m.schema.media).values({ key: "unit/pending.png", kind: "image", mime: "image/png", bytes: 1, status: "pending" }).returning({ id: m.schema.media.id });
    await m.db.getDb().update(m.schema.posts).set({ draftDoc: { type: "doc", content: [{ type: "image", attrs: { mediaId: pend!.id, alt: "" } }] } }).where(eq(m.schema.posts.id, id));
    await expect(m.pub.publishPost(id)).rejects.toMatchObject({ code: "media_not_ready" });
    await m.db.getDb().update(m.schema.posts).set({ draftDoc: { type: "doc", content: [{ type: "paragraph" }] }, coverMediaId: pend!.id }).where(eq(m.schema.posts.id, id));
    await expect(m.pub.publishPost(id)).rejects.toMatchObject({ code: "media_not_ready" });
    await m.db.getDb().update(m.schema.media).set({ status: "ready" }).where(eq(m.schema.media.id, pend!.id));
    await expect(m.pub.publishPost(id)).resolves.toBeTruthy();
    await m.db.getDb().update(m.schema.posts).set({ coverMediaId: null }).where(eq(m.schema.posts.id, id));
    await m.db.getDb().delete(m.schema.media).where(eq(m.schema.media.id, pend!.id));
  });
});
