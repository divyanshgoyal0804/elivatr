import { eq } from "drizzle-orm";
import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { hasUnpublishedChanges } from "@/lib/posts/derive";
import { PostStateError, deletePostPermanently, publishPostDetailed, restorePost, trashPost, unpublishPost } from "@/lib/posts/publish";
import { readTextLimited } from "@/lib/security/body";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const ACTIONS = new Set(["publish", "unpublish", "trash", "restore", "delete"]);

const err = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: NO_STORE });

/**
 * POST /api/admin/posts/:id/{publish|unpublish|trash|restore|delete}/   body: {} or { baseRevision }
 * Every state change revalidates the public site (article, archives, home, sitemap) inside lib/posts/publish.ts.
 */
export const POST = withAdminApi(async (session, req: Request, ctx: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success || !ACTIONS.has(action)) return err(404, "not_found", "Not found.");
  let body: { baseRevision?: number } = {};
  try {
    const text = await readTextLimited(req, 4096);
    if (text) body = z.object({ baseRevision: z.number().int().min(0).optional() }).parse(JSON.parse(text));
  } catch {
    return err(400, "bad_request", "Invalid request.");
  }
  const db = getDb();
  const [p] = await db.select().from(posts).where(eq(posts.id, id));
  if (!p) return err(404, "not_found", "Post not found.");
  try {
    switch (action) {
      case "publish":
        if (body.baseRevision === undefined) return err(400, "base_revision_required", "baseRevision is required to publish.");
        if (body.baseRevision !== p.draftRevision) return err(409, "conflict", "The draft changed since you last saved. Save again, then publish.");
        await publishPostDetailed(id, { createdBy: session.user.id });
        break;
      case "unpublish": await unpublishPost(id); break;
      case "trash": await trashPost(id); break;
      case "restore": await restorePost(id); break;
      case "delete": await deletePostPermanently(id); return Response.json({ deleted: true }, { headers: NO_STORE });
    }
  } catch (e) {
    if (e instanceof PostStateError) return err(e.code === "not_found" ? 404 : 422, e.code, e.message);
    // two publishes racing for the same new address: the loser gets a clear 409
    const pg = e as { code?: string; cause?: { code?: string } };
    if ((pg.code ?? pg.cause?.code) === "23505") return err(409, "slug_conflict", "Another post just took that address. Choose a different one in Settings and publish again.");
    throw e;
  }
  const [after] = await db.select().from(posts).where(eq(posts.id, id));
  return Response.json({ status: after!.status, slug: after!.slug, hasUnpublishedChanges: hasUnpublishedChanges(after!), publishedAt: after!.publishedAt?.toISOString() ?? null }, { headers: NO_STORE });
});
