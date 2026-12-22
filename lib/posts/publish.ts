import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { authors, categories, postRevisionMedia, postRevisions, postTags, posts, tags, type RevisionMeta } from "@/lib/db/schema";
import { collectMediaIds, parseDoc } from "@/lib/editor/schema";

type Db = ReturnType<typeof getDb>;

export async function buildMeta(db: Db, postId: string, modifiedAt: Date | null): Promise<RevisionMeta> {
  const [p] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!p) throw new Error(`post ${postId} not found`);
  const author = p.authorId ? (await db.select().from(authors).where(eq(authors.id, p.authorId)))[0] : undefined;
  const category = p.categoryId ? (await db.select().from(categories).where(eq(categories.id, p.categoryId)))[0] : undefined;
  const tagRows = await db.select({ slug: tags.slug, name: tags.name }).from(postTags).innerJoin(tags, eq(tags.id, postTags.tagId)).where(eq(postTags.postId, postId));
  return {
    title: p.title,
    slug: p.slug,
    excerpt: p.excerpt,
    coverMediaId: p.coverMediaId,
    coverAlt: p.coverAlt,
    ogImageMediaId: p.ogImageMediaId,
    author: author ? { slug: author.slug, name: author.displayName } : null,
    category: category ? { slug: category.slug, name: category.name } : null,
    tags: tagRows,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    canonical: p.canonical,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    modifiedAt: (modifiedAt ?? p.updatedAt).toISOString(),
  };
}

/** Exact (structural) list of media a revision references: cover/og + image/video nodes, posters, tracks. */
export function revisionMediaIds(doc: Parameters<typeof collectMediaIds>[0], meta: Pick<RevisionMeta, "coverMediaId" | "ogImageMediaId">): string[] {
  return [...new Set([...collectMediaIds(doc), meta.coverMediaId, meta.ogImageMediaId].filter((x): x is string => !!x))];
}

/** Write the post_revision_media join rows for a revision (call for every revision kind that should keep media alive). */
export async function recordRevisionMedia(db: Db, revisionId: string, doc: Parameters<typeof collectMediaIds>[0], meta: Pick<RevisionMeta, "coverMediaId" | "ogImageMediaId">): Promise<void> {
  const ids = revisionMediaIds(doc, meta);
  if (ids.length) await db.insert(postRevisionMedia).values(ids.map((mediaId) => ({ revisionId, mediaId }))).onConflictDoNothing();
}

/**
 * Snapshot the current draft into an immutable publish revision and make it the public version.
 * `publishedAt` is kept if already set (or taken from opts); callers handle cache revalidation.
 */
export async function publishPost(postId: string, opts: { createdBy?: string | null; publishedAt?: Date; modifiedAt?: Date } = {}): Promise<string> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!p) throw new Error(`post ${postId} not found`);
    const doc = parseDoc(p.draftDoc ?? { type: "doc", content: [] });
    const publishedAt = opts.publishedAt ?? p.publishedAt ?? new Date();
    await tx.update(posts).set({ publishedAt }).where(eq(posts.id, postId));
    const meta = await buildMeta(tx as unknown as Db, postId, opts.modifiedAt ?? new Date());
    const [rev] = await tx
      .insert(postRevisions)
      .values({ postId, doc, docVersion: p.docVersion, meta, kind: "publish", createdBy: opts.createdBy ?? null })
      .returning({ id: postRevisions.id });
    await recordRevisionMedia(tx as unknown as Db, rev!.id, doc, meta);
    await tx
      .update(posts)
      .set({ status: "published", publishedRevisionId: rev!.id, trashedAt: null, updatedAt: new Date() })
      .where(eq(posts.id, postId));
    return rev!.id;
  });
}

export async function unpublishPost(postId: string): Promise<void> {
  await getDb().update(posts).set({ status: "draft", publishedRevisionId: null, updatedAt: new Date() }).where(eq(posts.id, postId));
}
