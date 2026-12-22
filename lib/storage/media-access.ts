import "server-only";
import { and, eq, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { media, postRevisions, posts } from "@/lib/db/schema";

/**
 * A media row is public only when a PUBLISHED post's published revision references it
 * (cover, og image, or any mediaId/posterId/track mediaId in the revision doc).
 */
export async function isMediaPublic(id: string): Promise<boolean> {
  const db = getDb();
  const needle = JSON.stringify(id);
  const rows = await db
    .select({ id: posts.id })
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(
      and(
        eq(posts.status, "published"),
        or(
          sql`${postRevisions.meta}->>'coverMediaId' = ${id}`,
          sql`${postRevisions.meta}->>'ogImageMediaId' = ${id}`,
          sql`${postRevisions.doc}::text LIKE ${"%" + needle.slice(1, -1) + "%"}`,
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function getMediaRow(id: string) {
  const [row] = await getDb().select().from(media).where(eq(media.id, id)).limit(1);
  return row ?? null;
}
