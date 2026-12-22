/** E2E helper (TEST database only): `tsx publish-with-media.ts publish|unpublish <mediaId> [<slug>]`. */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { publishPost, unpublishPost } from "@/lib/posts/publish";

async function main() {
  if (!/elivatr_test/.test(process.env.DATABASE_URL ?? "")) throw new Error("refusing to touch a non-test database");
  const [action, mediaId, slug = "e2e-media-post"] = process.argv.slice(2);
  const db = getDb();
  if (action === "publish") {
    await db.delete(posts).where(eq(posts.slug, slug));
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "media post" }] }, { type: "image", attrs: { mediaId, alt: "x" } }] };
    const [p] = await db.insert(posts).values({ slug, title: "E2E Media Post", status: "draft", draftDoc: doc }).returning({ id: posts.id });
    await publishPost(p!.id);
  } else {
    const [p] = await db.select({ id: posts.id }).from(posts).where(eq(posts.slug, slug));
    if (action === "unpublish" && p) await unpublishPost(p.id);
    if (action === "delete") await db.delete(posts).where(eq(posts.slug, slug));
  }
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
