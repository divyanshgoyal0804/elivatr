import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getMediaRow } from "@/lib/storage/media-access";
import { claimForProcessing, failUpload, mediaDto, releaseClaim, UploadFailure, verifyAndFinalise } from "@/lib/storage/media-service";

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
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: { code: "bad_request", message: "Invalid request." } }, { status: 400, headers: NO_STORE });

  // Atomic claim: only one request ever finalises a row; duplicates/retries just observe the settled state.
  const claimed = await claimForProcessing(id);
  if (!claimed) {
    const cur = await getMediaRow(id);
    if (!cur) return Response.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
    if (cur.status === "ready") return Response.json({ media: mediaDto(cur) }, { headers: NO_STORE });
    if (cur.status === "failed") return Response.json({ error: { code: cur.error ?? "failed", message: "This upload already failed. Please upload the file again." } }, { status: 422, headers: NO_STORE });
    return Response.json({ error: { code: "processing", message: "This upload is still being processed. Try again in a moment." } }, { status: 409, headers: { ...NO_STORE, "Retry-After": "2" } });
  }
  try {
    const done = await verifyAndFinalise(claimed, parsed.data.parts);
    return Response.json({ media: mediaDto(done) }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof UploadFailure) {
      await failUpload(claimed, e.code);
      return Response.json({ error: { code: e.code, message: e.message } }, { status: 422, headers: NO_STORE });
    }
    // Transient storage/DB problem: keep the object, let the client retry /complete.
    console.error("media complete: transient error", e);
    await releaseClaim(id).catch(() => undefined);
    return Response.json({ error: { code: "temporary", message: "Storage is temporarily unavailable. Please try again." } }, { status: 503, headers: { ...NO_STORE, "Retry-After": "3" } });
  }
});
