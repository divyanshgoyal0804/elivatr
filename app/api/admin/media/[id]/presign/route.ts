import { withAdminApi } from "@/lib/auth/guard";
import { getMediaRow } from "@/lib/storage/media-access";
import { presignFor } from "@/lib/storage/media-service";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST → fresh presigned upload instructions for a still-pending row (retry after a network failure / expiry). */
export const POST = withAdminApi(async (_s, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const row = UUID.test(id) ? await getMediaRow(id) : null;
  if (!row || row.status !== "pending") return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ id, upload: await presignFor(row) }, { headers: { "Cache-Control": "no-store" } });
});
