import { desc } from "drizzle-orm";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export const GET = withAdminApi(async () => {
  const rows = await getDb()
    .select({ id: posts.id, slug: posts.slug, title: posts.title, status: posts.status, draftUpdatedAt: posts.draftUpdatedAt })
    .from(posts)
    .orderBy(desc(posts.updatedAt));
  return Response.json({ posts: rows }, { headers: { "Cache-Control": "no-store" } });
});
