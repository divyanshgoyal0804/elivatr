import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";

export const POSTS_TAG = "posts";
export const SITEMAP_TAG = "sitemap";
export const postTag = (slug: string) => `post:${slug}`;

export interface RevalidateScope {
  slug: string;
  /** Other article slugs touched by the same change (old slug after a rename). */
  extraSlugs?: string[];
  categorySlugs?: string[];
  tagSlugs?: string[];
  authorSlug?: string | null;
}

/** Call after publish / unpublish / trash / metadata change of a published post. Only inside a request or action. */
export function revalidatePostChange(scope: RevalidateScope): void {
  revalidateTag(POSTS_TAG);
  revalidateTag(postTag(scope.slug));
  revalidateTag(SITEMAP_TAG);
  revalidatePath("/");
  revalidatePath("/blog/");
  revalidatePath(`/${scope.slug}/`);
  for (const s of scope.extraSlugs ?? []) {
    revalidateTag(postTag(s));
    revalidatePath(`/${s}/`);
  }
  for (const c of scope.categorySlugs ?? []) revalidatePath(`/category/${c}/`);
  for (const t of scope.tagSlugs ?? []) revalidatePath(`/tag/${t}/`);
  if (scope.authorSlug) revalidatePath(`/author/${scope.authorSlug}/`);
}

export function mergeScopes(a: RevalidateScope | null, b: RevalidateScope | null): RevalidateScope | null {
  if (!a || !b) return a ?? b;
  const uniq = (...x: Array<string[] | undefined>) => [...new Set(x.flatMap((y) => y ?? []))];
  return {
    slug: b.slug,
    extraSlugs: uniq(a.extraSlugs, b.extraSlugs, a.slug !== b.slug ? [a.slug] : []),
    categorySlugs: uniq(a.categorySlugs, b.categorySlugs),
    tagSlugs: uniq(a.tagSlugs, b.tagSlugs),
    authorSlug: b.authorSlug ?? a.authorSlug,
  };
}

/**
 * Revalidate, tolerating only the "not inside a Next.js request" case (CLI scripts such as the importer and e2e seeds
 * call the publish functions directly; their caches fall back to the 60s TTL). Any other error propagates.
 */
export function revalidateSafely(scope: RevalidateScope | null): void {
  if (!scope) return;
  try {
    revalidatePostChange(scope);
  } catch (e) {
    if (!/static generation store missing|outside.*request|workStore/i.test(String((e as Error)?.message))) throw e;
  }
}
