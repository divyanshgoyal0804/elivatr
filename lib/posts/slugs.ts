import "server-only";
import { and, eq, like, ne, or } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { posts, redirects } from "@/lib/db/schema";
import { listPages } from "@/lib/content";
import { RESERVED_SLUGS, isValidSlug } from "./derive";

type Db = ReturnType<typeof getDb>;

/** Root-level slugs owned by static site pages. */
export function staticSlugs(): Set<string> {
  const out = new Set<string>(RESERVED_SLUGS);
  for (const p of listPages()) {
    const m = /^\/([^/]+)\/$/.exec(p.path);
    if (m?.[1]) out.add(m[1]);
  }
  return out;
}

/** Why a slug can't be used for `selfId`, or null when it's free. */
export async function slugProblem(db: Db, slug: string, selfId: string): Promise<string | null> {
  if (!isValidSlug(slug)) return "Use lowercase letters, numbers and single hyphens only.";
  if (staticSlugs().has(slug)) return "That address is used by another page on the site.";
  const [other] = await db.select({ id: posts.id }).from(posts).where(and(ne(posts.id, selfId), or(eq(posts.slug, slug), eq(posts.draftSlug, slug)))).limit(1);
  if (other) return "Another post already uses this address.";
  const [self] = await db.select({ slug: posts.slug }).from(posts).where(eq(posts.id, selfId)).limit(1);
  const [red] = await db.select().from(redirects).where(eq(redirects.fromSlug, slug)).limit(1);
  if (red && red.toSlug !== self?.slug) return "This address redirects to another post.";
  return null;
}

/** Slugs sharing a prefix (to pick the next free `-2`, `-3`…). */
export async function takenWithPrefix(db: Db, base: string, selfId: string): Promise<Set<string>> {
  const rows = await db.select({ s: posts.slug, d: posts.draftSlug }).from(posts).where(and(ne(posts.id, selfId), or(like(posts.slug, `${base}%`), like(posts.draftSlug, `${base}%`))));
  const set = new Set<string>(staticSlugs());
  for (const r of rows) { set.add(r.s); if (r.d) set.add(r.d); }
  for (const r of await db.select({ f: redirects.fromSlug }).from(redirects).where(like(redirects.fromSlug, `${base}%`))) set.add(r.f);
  return set;
}
