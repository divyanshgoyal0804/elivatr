import "server-only";
import { and, eq, like, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { media, postRevisionMedia, posts } from "@/lib/db/schema";

/**
 * Public only when (a) the media is a site asset (source_ref "site:…"), or (b) the PUBLISHED revision of a
 * published post references it. References are exact rows in post_revision_media, written at publish time
 * (cover/og + image/video nodes, posters, caption tracks) — no text search over documents.
 */
export async function isMediaPublic(id: string): Promise<boolean> {
  const db = getDb();
  const [site] = await db.select({ id: media.id }).from(media).where(and(eq(media.id, id), like(media.sourceRef, "site:%"))).limit(1);
  if (site) return true;
  const rows = await db
    .select({ id: posts.id })
    .from(postRevisionMedia)
    .innerJoin(posts, eq(posts.publishedRevisionId, postRevisionMedia.revisionId))
    .where(and(eq(postRevisionMedia.mediaId, id), eq(posts.status, "published")))
    .limit(1);
  return rows.length > 0;
}

export async function getMediaRow(id: string) {
  const [row] = await getDb().select().from(media).where(eq(media.id, id)).limit(1);
  return row ?? null;
}

/**
 * Every media id still referenced by any post: drafts (posts.draft_doc + cover/og columns) and ALL revisions
 * (join table, plus a structural jsonb-path scan so correctness doesn't depend on join-table upkeep by other writers).
 */
export async function findReferencedMediaIds(onlyId?: string): Promise<Set<string>> {
  const db = getDb();
  const rows = await db.execute<{ id: string }>(sql`
    SELECT m.id::text AS id FROM media m WHERE ${onlyId ? sql`m.id = ${onlyId}::uuid AND` : sql``} (
      EXISTS (SELECT 1 FROM post_revision_media prm WHERE prm.media_id = m.id)
      OR EXISTS (SELECT 1 FROM posts p WHERE p.cover_media_id = m.id OR p.og_image_media_id = m.id)
      OR EXISTS (SELECT 1 FROM posts p WHERE p.draft_doc IS NOT NULL AND (
            jsonb_path_exists(p.draft_doc, 'lax $.**.attrs.mediaId ? (@ == $id)', jsonb_build_object('id', m.id::text))
         OR jsonb_path_exists(p.draft_doc, 'lax $.**.attrs.posterId ? (@ == $id)', jsonb_build_object('id', m.id::text))
         OR jsonb_path_exists(p.draft_doc, 'lax $.**.attrs.tracks[*].mediaId ? (@ == $id)', jsonb_build_object('id', m.id::text))))
      OR EXISTS (SELECT 1 FROM post_revisions r WHERE
            jsonb_path_exists(r.doc, 'lax $.**.attrs.mediaId ? (@ == $id)', jsonb_build_object('id', m.id::text))
         OR jsonb_path_exists(r.doc, 'lax $.**.attrs.posterId ? (@ == $id)', jsonb_build_object('id', m.id::text))
         OR jsonb_path_exists(r.doc, 'lax $.**.attrs.tracks[*].mediaId ? (@ == $id)', jsonb_build_object('id', m.id::text))
         OR r.meta->>'coverMediaId' = m.id::text OR r.meta->>'ogImageMediaId' = m.id::text))
  `);
  return new Set((rows as unknown as Array<{ id: string }>).map((r) => r.id));
}
