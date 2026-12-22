import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getMediaRow } from "@/lib/storage/media-access";
import { failUpload, mediaDto, UploadFailure, verifyAndFinalise } from "@/lib/storage/media-service";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bodySchema = z.object({ parts: z.array(z.object({ partNumber: z.number().int().min(1).max(10000), etag: z.string().min(1).max(200) })).max(10000).optional() });

/**
 * POST (multipart uploads send {parts:[{partNumber, etag}]}) → verifies the stored bytes and finalises the media row.
 * 200 → {media}; 422 → {error:{code,message}} and the object is deleted + row marked failed.
 */
export const POST = withAdminApi(async (_s, req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const row = UUID.test(id) ? await getMediaRow(id) : null;
  if (!row) return Response.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  if (row.status === "ready") return Response.json({ media: mediaDto(row) }, { headers: NO_STORE });
  if (row.status === "failed") return Response.json({ error: { code: row.error ?? "failed", message: "This upload already failed. Please upload the file again." } }, { status: 422, headers: NO_STORE });
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: { code: "bad_request", message: "Invalid request." } }, { status: 400, headers: NO_STORE });
  try {
    const done = await verifyAndFinalise(row, parsed.data.parts);
    return Response.json({ media: mediaDto(done) }, { headers: NO_STORE });
  } catch (e) {
    const f = e instanceof UploadFailure ? e : new UploadFailure("internal", "The file could not be processed. Please try again.");
    if (!(e instanceof UploadFailure)) console.error("media complete failed", e);
    await failUpload(row, f.code);
    return Response.json({ error: { code: f.code, message: f.message } }, { status: 422, headers: NO_STORE });
  }
});
