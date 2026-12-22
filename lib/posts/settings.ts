import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { authors, categories, media, postTags, posts, tags, type Post } from "@/lib/db/schema";
import { emptyDoc } from "@/lib/editor/schema";
import { LIMITS, hasUnpublishedChanges, isAutoSlug, slugify, validateCanonical, validateLength } from "./derive";
import type { DraftDto, PostSettings, SettingsErrors, SettingsPatch } from "./settings-types";
import { slugProblem } from "./slugs";

type Db = ReturnType<typeof getDb>;

export async function loadSettings(db: Db, p: Post): Promise<PostSettings> {
  const [author] = p.authorId ? await db.select().from(authors).where(eq(authors.id, p.authorId)) : [];
  const tagRows = await db.select({ name: tags.name }).from(postTags).innerJoin(tags, eq(tags.id, postTags.tagId)).where(eq(postTags.postId, p.id));
  const slug = p.draftSlug ?? p.slug;
  return {
    slug: isAutoSlug(slug) ? "" : slug,
    excerpt: p.excerpt,
    authorName: author?.displayName ?? "",
    categoryId: p.categoryId,
    tags: tagRows.map((t) => t.name).sort((a, b) => a.localeCompare(b)),
    publishedAt: (p.draftPublishedAt ?? p.publishedAt)?.toISOString() ?? null,
    coverMediaId: p.coverMediaId,
    coverAlt: p.coverAlt ?? "",
    seoTitle: p.seoTitle ?? "",
    seoDescription: p.seoDescription ?? "",
    canonical: p.canonical ?? "",
    ogImageMediaId: p.ogImageMediaId,
  };
}

export async function loadDraft(db: Db, p: Post): Promise<DraftDto> {
  return {
    title: p.title,
    doc: p.draftDoc ?? emptyDoc(),
    draftRevision: p.draftRevision,
    settings: await loadSettings(db, p),
    status: p.status,
    slug: p.draftSlug ?? p.slug,
    hasUnpublishedChanges: hasUnpublishedChanges(p),
  };
}

export async function ensureAuthor(db: Db, name: string): Promise<string> {
  const clean = name.trim();
  const [found] = await db.select({ id: authors.id }).from(authors).where(sql`lower(${authors.displayName}) = lower(${clean})`).limit(1);
  if (found) return found.id;
  const base = slugify(clean) || "author";
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const [row] = await db.insert(authors).values({ slug, displayName: clean }).onConflictDoNothing().returning({ id: authors.id });
    if (row) return row.id;
  }
  throw new Error("could not create author");
}

export async function ensureTag(db: Db, name: string): Promise<string> {
  const clean = name.trim();
  const slug = slugify(clean) || "tag";
  const [row] = await db.insert(tags).values({ slug, name: clean }).onConflictDoNothing().returning({ id: tags.id });
  if (row) return row.id;
  const [ex] = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, slug));
  return ex!.id;
}

/**
 * Validate a settings patch and apply every valid field to the post (inside the caller's transaction).
 * Invalid fields are NOT applied and reported in `errors`; the rest of the save still succeeds, so a bad slug
 * can never block saving the article text.
 */
export async function applySettings(db: Db, p: Post, patch: SettingsPatch): Promise<{ set: Partial<typeof posts.$inferInsert>; errors: SettingsErrors }> {
  const set: Partial<typeof posts.$inferInsert> = {};
  const errors: SettingsErrors = {};

  if (patch.slug !== undefined) {
    const wanted = (patch.slug ?? "").trim();
    const live = !!p.publishedRevisionId;
    if (!wanted) {
      if (live) set.draftSlug = null;
      else if (!isAutoSlug(p.slug)) { set.slug = `untitled-${Math.random().toString(16).slice(2, 12).padEnd(10, "0")}`; set.draftSlug = null; }
    } else if (wanted !== (p.draftSlug ?? p.slug)) {
      const problem = await slugProblem(db, wanted, p.id);
      if (problem) errors.slug = problem;
      else if (live) set.draftSlug = wanted === p.slug ? null : wanted;
      else { set.slug = wanted; set.draftSlug = null; }
    }
  }
  const lenErr = (key: keyof PostSettings, label: string, v: string | null | undefined, max: number) => {
    const m = validateLength(label, v, max);
    if (m) errors[key] = m;
    return !m;
  };
  if (patch.excerpt !== undefined && lenErr("excerpt", "Excerpt", patch.excerpt, LIMITS.excerpt)) set.excerpt = patch.excerpt.trim();
  if (patch.seoTitle !== undefined && lenErr("seoTitle", "SEO title", patch.seoTitle, LIMITS.seoTitle)) set.seoTitle = patch.seoTitle?.trim() || null;
  if (patch.seoDescription !== undefined && lenErr("seoDescription", "SEO description", patch.seoDescription, LIMITS.seoDescription)) set.seoDescription = patch.seoDescription?.trim() || null;
  if (patch.coverAlt !== undefined && lenErr("coverAlt", "Alt text", patch.coverAlt, LIMITS.alt)) set.coverAlt = patch.coverAlt?.trim() || null;
  if (patch.canonical !== undefined) {
    const c = validateCanonical(patch.canonical);
    if (c.ok) set.canonical = c.value;
    else errors.canonical = c.message;
  }
  if (patch.publishedAt !== undefined) set.draftPublishedAt = patch.publishedAt ? new Date(patch.publishedAt) : null;

  for (const key of ["coverMediaId", "ogImageMediaId"] as const) {
    const id = patch[key];
    if (id === undefined) continue;
    if (id === null) { set[key] = null; continue; }
    const [m] = await db.select({ id: media.id }).from(media).where(and(eq(media.id, id), eq(media.status, "ready"), inArray(media.kind, ["image", "poster"]))).limit(1);
    if (m) set[key] = id;
    else errors[key] = "That image is not available. Upload it again.";
  }
  if (patch.categoryId !== undefined) {
    if (patch.categoryId === null) set.categoryId = null;
    else {
      const [c] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, patch.categoryId));
      if (c) set.categoryId = c.id;
      else errors.categoryId = "That category no longer exists.";
    }
  }
  if (patch.authorName !== undefined) set.authorId = patch.authorName.trim() ? await ensureAuthor(db, patch.authorName) : null;
  if (patch.tags !== undefined) {
    const ids = [...new Set(await Promise.all([...new Set(patch.tags.map((t) => t.trim()).filter(Boolean))].map((t) => ensureTag(db, t))))];
    await db.delete(postTags).where(eq(postTags.postId, p.id));
    if (ids.length) await db.insert(postTags).values(ids.map((tagId) => ({ postId: p.id, tagId }))).onConflictDoNothing();
  }
  return { set, errors };
}
