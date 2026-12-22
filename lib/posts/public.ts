export interface PublicPostSummary {
  slug: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  coverMediaId: string | null;
  category: string | null;
}

/** Latest published posts, newest first. Stub: replaced by the DB implementation on merge. */
export async function getLatestPosts(n: number): Promise<Array<{slug: string; title: string; excerpt: string; publishedAt: string; coverMediaId: string | null; category: string | null}>> {
  void n;
  return [];
}
