import { withAdminApi } from "@/lib/auth/guard";
import { discardMedia } from "@/lib/storage/media-service";
import { findReferencedMediaIds, getMediaRow } from "@/lib/storage/media-access";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** DELETE: cancels a pending/failed upload (aborts multipart + deletes the object) or removes unreferenced media. */
export const DELETE = withAdminApi(async (_s, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const row = UUID.test(id) ? await getMediaRow(id) : null;
  if (!row) return Response.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  if (row.status === "ready" && (await findReferencedMediaIds(id)).has(id)) {
    return Response.json({ error: { code: "in_use", message: "This file is used by a post. Remove it from the post first." } }, { status: 409, headers: NO_STORE });
  }
  await discardMedia(row);
  return Response.json({ ok: true }, { headers: NO_STORE });
});
