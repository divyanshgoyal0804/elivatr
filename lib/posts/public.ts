import "server-only";
import { unstable_cache } from "next/cache";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { media, postRevisions, posts, type RevisionMeta } from "@/lib/db/schema";
import { collectMediaIds, type Doc } from "@/lib/editor/schema";
import { POSTS_TAG, SITEMAP_TAG, postTag } from "./revalidate";

export const PAGE_SIZE = 10;
const FALLBACK_REVALIDATE = 60;

export interface PostCard {
  slug: string;
  title: string;
  excerpt: string;
  publishedAt: string; // ISO
  coverMediaId: string | null;
  category: { slug: string; name: string } | null;
  author: { slug: string; name: string } | null;
}

export type ArchiveFilter =
  | { kind: "all" }
  | { kind: "category"; slug: string }
  | { kind: "tag"; slug: string }
  | { kind: "author"; slug: string };

const published = () => and(eq(posts.status, "published"), sql`${posts.publishedAt} is not null`);

function filterSql(f: ArchiveFilter): SQL | undefined {
  switch (f.kind) {
    case "category": return sql`${postRevisions.meta}->'category'->>'slug' = ${f.slug}`;
    case "author": return sql`${postRevisions.meta}->'author'->>'slug' = ${f.slug}`;
    case "tag": return sql`${postRevisions.meta}->'tags' @> ${JSON.stringify([{ slug: f.slug }])}::jsonb`;
    default: return undefined;
  }
}

function toCard(row: { publishedAt: Date | null; meta: RevisionMeta; slug: string }): PostCard {
  return {
    slug: row.slug,
    title: row.meta.title,
    excerpt: row.meta.excerpt,
    publishedAt: row.publishedAt!.toISOString(),
    coverMediaId: row.meta.coverMediaId,
    category: row.meta.category,
    author: row.meta.author,
  };
}

async function queryArchive(f: ArchiveFilter, page: number, pageSize: number) {
  const db = getDb();
  const where = and(published(), filterSql(f));
  const base = db.select({ slug: posts.slug, publishedAt: posts.publishedAt, meta: postRevisions.meta }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId));
  const rows = await base.where(where).orderBy(desc(posts.publishedAt), desc(posts.id)).limit(pageSize).offset((page - 1) * pageSize);
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId)).where(where);
  return { items: rows.map(toCard), total: n, page, pageSize, pages: Math.max(1, Math.ceil(n / pageSize)) };
}

/** Published posts for an archive page, newest first. Cached with tag "posts". */
export const getArchive = unstable_cache(
  async (kind: ArchiveFilter["kind"], slug: string, page: number) => {
    const f = (kind === "all" ? { kind } : { kind, slug }) as ArchiveFilter;
    return queryArchive(f, page, PAGE_SIZE);
  },
  ["archive"],
  { tags: [POSTS_TAG], revalidate: FALLBACK_REVALIDATE },
);

/** Display name of a taxonomy/author term, from published revisions only (null → 404). */
export const getTermName = unstable_cache(
  async (kind: "category" | "tag" | "author", slug: string): Promise<string | null> => {
    const db = getDb();
    const rows = await db.select({ meta: postRevisions.meta }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId)).where(and(published(), filterSql({ kind, slug } as ArchiveFilter))).limit(1);
    const m = rows[0]?.meta;
    if (!m) return null;
    if (kind === "category") return m.category?.name ?? null;
    if (kind === "author") return m.author?.name ?? null;
    return m.tags.find((t) => t.slug === slug)?.name ?? null;
  },
  ["term-name"],
  { tags: [POSTS_TAG], revalidate: FALLBACK_REVALIDATE },
);

/** Escape `%`, `_` and `\` so user input is matched literally by ILIKE. */
export const escapeLike = (term: string) => term.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * GET /blog/?s=term — server-side ILIKE over the PUBLISHED revision only: title, excerpt and body text (every `text`
 * node of the doc). Never reads drafts. Not cached: the term is unbounded user input.
 */
export async function searchPosts(rawTerm: string, page: number, pageSize = PAGE_SIZE) {
  const term = rawTerm.trim().slice(0, 100);
  if (!term) return { items: [] as PostCard[], total: 0, page, pageSize, pages: 1 };
  const like = `%${escapeLike(term)}%`;
  const db = getDb();
  const match = sql`(${postRevisions.meta}->>'title' ilike ${like} or ${postRevisions.meta}->>'excerpt' ilike ${like} or (select string_agg(t #>> '{}', ' ') from jsonb_path_query(${postRevisions.doc}, 'strict $.**.text') t) ilike ${like})`;
  const where = and(published(), match);
  const from = db.select({ slug: posts.slug, publishedAt: posts.publishedAt, meta: postRevisions.meta }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId));
  const rows = await from.where(where).orderBy(desc(posts.publishedAt), desc(posts.id)).limit(pageSize).offset((page - 1) * pageSize);
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId)).where(where);
  return { items: rows.map(toCard), total: n, page, pageSize, pages: Math.max(1, Math.ceil(n / pageSize)) };
}

/** Blog sidebar data, derived from published posts only. */
export const getSidebarData = unstable_cache(
  async () => {
    const db = getDb();
    const rows = await db.select({ slug: posts.slug, publishedAt: posts.publishedAt, meta: postRevisions.meta }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId)).where(published()).orderBy(desc(posts.publishedAt), desc(posts.id));
    const cats = new Map<string, string>();
    const tags = new Map<string, string>();
    for (const r of rows) {
      if (r.meta.category) cats.set(r.meta.category.slug, r.meta.category.name);
      for (const t of r.meta.tags) tags.set(t.slug, t.name);
    }
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    return {
      categories: [...cats].map(([slug, name]) => ({ slug, name })).sort(byName),
      tags: [...tags].map(([slug, name]) => ({ slug, name })).sort(byName),
      recent: rows.slice(0, 5).map((r) => ({ slug: r.slug, title: r.meta.title })),
    };
  },
  ["blog-sidebar"],
  { tags: [POSTS_TAG], revalidate: FALLBACK_REVALIDATE },
);

/** Newest published posts (homepage). Shape is a contract with the homepage task. */
export const getLatestPosts = unstable_cache(
  async (n: number): Promise<Array<Pick<PostCard, "slug" | "title" | "excerpt" | "publishedAt" | "coverMediaId" | "category">>> => {
    const { items } = await queryArchive({ kind: "all" }, 1, Math.max(1, Math.floor(n)));
    return items.map(({ slug, title, excerpt, publishedAt, coverMediaId, category }) => ({ slug, title, excerpt, publishedAt, coverMediaId, category }));
  },
  ["latest-posts"],
  { tags: [POSTS_TAG], revalidate: FALLBACK_REVALIDATE },
);

export interface PublishedPost {
  slug: string;
  meta: RevisionMeta;
  doc: Doc;
  publishedAt: string;
  media: Record<string, { width: number | null; height: number | null; variants: number[]; mime: string }>;
}

export type MediaMap = PublishedPost["media"];

/** Dimensions/variants of the media a document uses (for srcset/aspect ratios in the shared renderer). */
export async function loadMediaMap(ids: string[]): Promise<MediaMap> {
  if (!ids.length) return {};
  const dims = await getDb().select({ id: media.id, width: media.width, height: media.height, mime: media.mime, variants: media.variants }).from(media).where(inArray(media.id, ids));
  return Object.fromEntries(dims.map((d) => [d.id, { width: d.width, height: d.height, mime: d.mime, variants: Object.values((d.variants ?? {}) as Record<string, { width: number }>).map((v) => v.width).sort((x, y) => x - y) }]));
}

/** The published revision of a post — never the draft. */
export async function getPublishedPost(slug: string): Promise<PublishedPost | null> {
  return unstable_cache(
    async (): Promise<PublishedPost | null> => {
      const db = getDb();
      const [row] = await db
        .select({ slug: posts.slug, publishedAt: posts.publishedAt, meta: postRevisions.meta, doc: postRevisions.doc })
        .from(posts)
        .innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId))
        .where(and(published(), eq(posts.slug, slug)))
        .limit(1);
      if (!row) return null;
      const doc = row.doc as Doc;
      const ids = [...new Set([...collectMediaIds(doc), ...(row.meta.coverMediaId ? [row.meta.coverMediaId] : [])])];
      const mediaMap = await loadMediaMap(ids);
      return { slug: row.slug, meta: row.meta, doc, publishedAt: row.publishedAt!.toISOString(), media: mediaMap };
    },
    ["post", slug],
    { tags: [POSTS_TAG, postTag(slug)], revalidate: FALLBACK_REVALIDATE },
  )();
}

/** Sitemap + static params source: published posts and the terms they use. */
export const getPublishedIndex = unstable_cache(
  async () => {
    const db = getDb();
    const rows = await db.select({ slug: posts.slug, publishedAt: posts.publishedAt, meta: postRevisions.meta }).from(posts).innerJoin(postRevisions, eq(postRevisions.id, posts.publishedRevisionId)).where(published()).orderBy(desc(posts.publishedAt));
    const cats = new Map<string, string>();
    const tgs = new Map<string, string>();
    const auths = new Map<string, string>();
    for (const r of rows) {
      if (r.meta.category) cats.set(r.meta.category.slug, r.meta.category.name);
      if (r.meta.author) auths.set(r.meta.author.slug, r.meta.author.name);
      for (const t of r.meta.tags) tgs.set(t.slug, t.name);
    }
    return {
      posts: rows.map((r) => ({ slug: r.slug, lastModified: r.meta.modifiedAt ?? r.publishedAt!.toISOString() })),
      categories: [...cats.keys()],
      tags: [...tgs.keys()],
      authors: [...auths.keys()],
    };
  },
  ["published-index"],
  { tags: [POSTS_TAG, SITEMAP_TAG], revalidate: FALLBACK_REVALIDATE },
);
