import { getAdminSession } from "@/lib/auth/guard";
import { getObject } from "@/lib/storage/s3";
import { getMediaRow, isMediaPublic } from "@/lib/storage/media-access";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * Minimal media route (Task 9 extends: variants, Range, caching).
 * Streams the original only if the media is referenced by a published revision, or the requester is admin.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; variant?: string[] }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return notFound();
  const row = await getMediaRow(id);
  if (!row || row.status !== "ready") return notFound();
  const admin = await getAdminSession();
  const isPublic = admin ? true : await isMediaPublic(id);
  if (!isPublic) return notFound();
  try {
    const obj = await getObject(row.key);
    if (!obj.Body) return notFound();
    return new Response(obj.Body.transformToWebStream(), {
      headers: {
        "Content-Type": row.mime,
        ...(obj.ContentLength ? { "Content-Length": String(obj.ContentLength) } : {}),
        "Cache-Control": admin && !(await isMediaPublic(id)) ? "private, no-store" : "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return notFound();
  }
}
