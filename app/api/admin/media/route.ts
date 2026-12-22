import { randomUUID } from "node:crypto";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { media } from "@/lib/db/schema";
import { createMultipart } from "@/lib/storage/s3";
import { limits, listMedia, mediaDto, presignFor, useMultipart } from "@/lib/storage/media-service";
import { buildKey, isUploadKind, sanitiseFilename, validateDeclared } from "@/lib/storage/upload-rules";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

/** POST {filename, mime, bytes, kind} → creates a pending row and returns presigned upload instructions. */
export const POST = withAdminApi(async (session, req: Request) => {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const v = validateDeclared({ filename: body?.filename, mime: body?.mime, bytes: body?.bytes, kind: body?.kind }, limits());
  if (!v.ok) return Response.json({ error: v.error }, { status: 422, headers: NO_STORE });
  const key = buildKey(new Date(), randomUUID(), v.filename);
  const uploadId = useMultipart(v.bytes) ? await createMultipart(key, v.mime) : null;
  const [row] = await getDb()
    .insert(media)
    .values({ key, kind: v.kind, mime: v.mime, bytes: v.bytes, status: "pending", filename: sanitiseFilename(v.filename), uploadId, createdBy: session.user.id })
    .returning();
  const upload = await presignFor(row!);
  return Response.json({ id: row!.id, upload }, { status: 201, headers: NO_STORE });
});

/** GET ?kind=image|video|track&before=ISO&limit=50 → ready media, newest first (for the editor's media library). */
export const GET = withAdminApi(async (_s, req: Request) => {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind");
  const before = u.searchParams.get("before");
  const rows = await listMedia({
    kind: isUploadKind(kind) ? kind : undefined,
    before: before && !Number.isNaN(Date.parse(before)) ? new Date(before) : undefined,
    limit: Number(u.searchParams.get("limit")) || 50,
  });
  return Response.json({ media: rows.map(mediaDto) }, { headers: NO_STORE });
});
