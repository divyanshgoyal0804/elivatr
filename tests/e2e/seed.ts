/** E2E fixtures (run with the TEST database): a draft, an unpublished post, their media, and the admin user cleanup. */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import { inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db/client";
import { media, posts, user } from "@/lib/db/schema";
import { publishPost, unpublishPost } from "@/lib/posts/publish";
import { putObject } from "@/lib/storage/s3";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function mediaRow(tag: string) {
  const key = `e2e/${tag}.png`;
  await putObject(key, PNG, "image/png");
  const db = getDb();
  const [row] = await db.insert(media).values({ key, kind: "image", mime: "image/png", bytes: PNG.length, width: 1, height: 1, status: "ready", sourceRef: `e2e-${tag}` }).onConflictDoUpdate({ target: media.sourceRef, set: { key } }).returning({ id: media.id });
  return row!.id;
}

async function main() {
  if (!/elivatr_test/.test(process.env.DATABASE_URL ?? "")) throw new Error("refusing to seed a non-test database");
  const db = getDb();
  await db.delete(posts).where(inArray(posts.slug, ["e2e-draft-secret", "e2e-unpublished"]));
  await db.delete(user).where(inArray(user.email, ["e2e-admin@example.test"]));

  const draftMedia = await mediaRow("draft");
  const unpubMedia = await mediaRow("unpublished");
  const doc = (id: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "secret body" }] }, { type: "image", attrs: { mediaId: id, alt: "" } }] });
  await db.insert(posts).values({ slug: "e2e-draft-secret", title: "E2E Draft Secret", status: "draft", draftDoc: doc(draftMedia), coverMediaId: draftMedia });
  const [u] = await db.insert(posts).values({ slug: "e2e-unpublished", title: "E2E Unpublished Post", status: "draft", draftDoc: doc(unpubMedia), coverMediaId: unpubMedia }).returning({ id: posts.id });
  await publishPost(u!.id);
  await unpublishPost(u!.id);
  console.log(JSON.stringify({ draftMedia, unpubMedia }));
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
