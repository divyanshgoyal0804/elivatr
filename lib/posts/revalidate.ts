import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";

export const POSTS_TAG = "posts";
export const SITEMAP_TAG = "sitemap";
export const postTag = (slug: string) => `post:${slug}`;

export interface RevalidateScope {
  slug: string;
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
  for (const c of scope.categorySlugs ?? []) revalidatePath(`/category/${c}/`);
  for (const t of scope.tagSlugs ?? []) revalidatePath(`/tag/${t}/`);
  if (scope.authorSlug) revalidatePath(`/author/${scope.authorSlug}/`);
}
