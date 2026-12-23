import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { authors, categories, media, postRevisionMedia, postRevisions, postTags, posts, redirects, tags, type RevisionMeta } from "@/lib/db/schema";
import { collectMediaIds, parseDoc } from "@/lib/editor/schema";
import { inArray } from "drizzle-orm";
import { deriveExcerpt, deriveSlug, isAutoSlug, uniqueSlug } from "./derive";
import { mergeScopes, revalidateSafely, type RevalidateScope } from "./revalidate";
import { takenWithPrefix } from "./slugs";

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

export class PostStateError extends Error {
  constructor(public code: "not_found" | "trashed" | "no_title" | "not_trashed" | "media_not_ready" | "conflict", message: string) {
    super(message);
  }
}

const scopeOf = (slug: string, m: Pick<RevisionMeta, "category" | "tags" | "author"> | null): RevalidateScope => ({
  slug,
  categorySlugs: m?.category ? [m.category.slug] : [],
  tagSlugs: m?.tags.map((t) => t.slug) ?? [],
  authorSlug: m?.author?.slug ?? null,
});

/** What is publicly visible right now for a post (slug + taxonomy of the live revision), or null when nothing is live. */
export async function liveScope(db: Db, postId: string): Promise<RevalidateScope | null> {
  const [row] = await db
    .select({ slug: posts.slug, meta: postRevisions.meta })
    .from(posts)
    .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
    .where(eq(posts.id, postId))
    .limit(1);
  return row ? scopeOf(row.slug, row.meta) : null;
}

export interface PublishResult { revisionId: string; slug: string; previousSlug: string | null }

/**
 * Snapshot the current draft into an immutable publish revision and make it the public version, then revalidate the
 * article, archives, home and sitemap (always — outside a Next request the call is skipped and the 60s TTL applies).
 * Resolves the slug (a renamed published post leaves a permanent redirect behind), the publish date
 * (explicit/imported date kept, else now) and the default excerpt.
 */
export async function publishPostDetailed(postId: string, opts: { baseRevision?: number; createdBy?: string | null; publishedAt?: Date; modifiedAt?: Date } = {}): Promise<PublishResult> {
  const db = getDb();
  const before = await liveScope(db, postId);
  const out = await db.transaction(async (tx) => {
    const [p] = await tx.select().from(posts).where(eq(posts.id, postId)).for("update").limit(1);
    if (!p) throw new PostStateError("not_found", `post ${postId} not found`);
    if (p.status === "trashed") throw new PostStateError("trashed", "Restore this post from the trash before publishing.");
    if (opts.baseRevision !== undefined && opts.baseRevision !== p.draftRevision) throw new PostStateError("conflict", "The draft changed since you last saved. Save again, then publish.");
    if (!p.title.trim() && !opts.createdBy?.startsWith("import")) throw new PostStateError("no_title", "Add a title before publishing.");
    const doc = parseDoc(p.draftDoc ?? { type: "doc", content: [] });

    // every referenced file must be fully uploaded and verified: never publish a broken image
    const wanted = [...new Set([...collectMediaIds(doc), p.coverMediaId, p.ogImageMediaId].filter((x): x is string => !!x))];
    if (wanted.length) {
      const ready = await tx.select({ id: media.id }).from(media).where(and(inArray(media.id, wanted), eq(media.status, "ready")));
      const ok = new Set(ready.map((r) => r.id));
      const bad = wanted.filter((x) => !ok.has(x));
      if (bad.length) throw new PostStateError("media_not_ready", `${bad.length} image or video in this article (or its cover/social image) is still uploading, failed, or missing. Wait for uploads to finish or remove it, then publish again.`);
    }

    let slug = p.slug;
    let previousSlug: string | null = null;
    if (p.draftSlug) {
      slug = p.draftSlug;
      if (p.publishedRevisionId && p.slug !== slug) previousSlug = p.slug;
    } else if (isAutoSlug(p.slug)) {
      const base = deriveSlug(p.title) || p.slug;
      const taken = await takenWithPrefix(tx as unknown as Db, base, postId);
      slug = uniqueSlug(base, (c) => taken.has(c));
    }
    if (slug !== p.slug) {
      await tx.update(posts).set({ slug, draftSlug: null }).where(eq(posts.id, postId));
      if (previousSlug) {
        await tx.insert(redirects).values({ fromSlug: previousSlug, toSlug: slug }).onConflictDoUpdate({ target: redirects.fromSlug, set: { toSlug: slug } });
        await tx.update(redirects).set({ toSlug: slug }).where(eq(redirects.toSlug, previousSlug));
      }
      await tx.delete(redirects).where(and(eq(redirects.fromSlug, slug)));
    } else if (p.draftSlug) {
      await tx.update(posts).set({ draftSlug: null }).where(eq(posts.id, postId));
    }

    const publishedAt = opts.publishedAt ?? p.draftPublishedAt ?? p.publishedAt ?? new Date();
    await tx.update(posts).set({ publishedAt, draftPublishedAt: null, ...(p.excerpt.trim() ? {} : { excerpt: deriveExcerpt(doc) }) }).where(eq(posts.id, postId));
    const meta = await buildMeta(tx as unknown as Db, postId, opts.modifiedAt ?? new Date());
    const [rev] = await tx
      .insert(postRevisions)
      .values({ postId, doc, docVersion: p.docVersion, meta, kind: "publish", createdBy: opts.createdBy ?? null })
      .returning({ id: postRevisions.id });
    await recordRevisionMedia(tx as unknown as Db, rev!.id, doc, meta);
    await tx
      .update(posts)
      .set({ status: "published", publishedRevisionId: rev!.id, publishedDraftRevision: p.draftRevision, trashedAt: null, updatedAt: new Date() })
      .where(eq(posts.id, postId));
    return { result: { revisionId: rev!.id, slug, previousSlug }, scope: { ...scopeOf(slug, meta), extraSlugs: previousSlug ? [previousSlug] : [] } as RevalidateScope };
  });
  revalidateSafely(mergeScopes(before, out.scope));
  return out.result;
}

export async function publishPost(postId: string, opts: { createdBy?: string | null; publishedAt?: Date; modifiedAt?: Date } = {}): Promise<string> {
  return (await publishPostDetailed(postId, opts)).revisionId;
}

async function takeOffline(postId: string, patch: Partial<typeof posts.$inferInsert>): Promise<void> {
  const db = getDb();
  const before = await liveScope(db, postId);
  await db.update(posts).set({ ...patch, publishedRevisionId: null, publishedDraftRevision: null, updatedAt: new Date() }).where(eq(posts.id, postId));
  revalidateSafely(before);
}

/** Public 404; the draft and all revisions are kept. */
export async function unpublishPost(postId: string): Promise<void> {
  await takeOffline(postId, { status: "draft" });
}

/** Soft delete: removed from the public site (and its media from public access) but recoverable. */
export async function trashPost(postId: string): Promise<void> {
  await takeOffline(postId, { status: "trashed", trashedAt: new Date() });
}

/** Back from the trash as a draft (never straight to published). */
export async function restorePost(postId: string): Promise<void> {
  const [row] = await getDb().update(posts).set({ status: "draft", trashedAt: null, updatedAt: new Date() }).where(and(eq(posts.id, postId), eq(posts.status, "trashed"))).returning({ id: posts.id });
  if (!row) throw new PostStateError("not_found", "That post is not in the trash.");
}

/** Permanently delete a trashed post and its revisions. Media files are reclaimed later by `npm run media:cleanup`. */
export async function deletePostPermanently(postId: string): Promise<void> {
  const [row] = await getDb().delete(posts).where(and(eq(posts.id, postId), eq(posts.status, "trashed"))).returning({ id: posts.id });
  if (!row) throw new PostStateError("not_trashed", "Only posts in the trash can be deleted permanently.");
}
