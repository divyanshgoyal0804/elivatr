import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { postRevisions, posts, user } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/** GET → revisions newest first (no documents; fetch one by id to preview). */
export const GET = withAdminApi(async (_s, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return Response.json({ error: "Not found" }, { status: 404 });
  const db = getDb();
  const [p] = await db.select({ pub: posts.publishedRevisionId }).from(posts).where(eq(posts.id, id));
  if (!p) return Response.json({ error: "Not found" }, { status: 404 });
  const rows = await db
    .select({ id: postRevisions.id, kind: postRevisions.kind, createdAt: postRevisions.createdAt, title: postRevisions.meta, author: user.name })
    .from(postRevisions)
    .leftJoin(user, eq(user.id, postRevisions.createdBy))
    .where(eq(postRevisions.postId, id))
    .orderBy(desc(postRevisions.createdAt))
    .limit(200);
  return Response.json(
    { revisions: rows.map((r) => ({ id: r.id, kind: r.kind, createdAt: r.createdAt.toISOString(), title: r.title.title, author: r.author ?? null, live: r.id === p.pub })) },
    { headers: { "Cache-Control": "no-store" } },
  );
});
