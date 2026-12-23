import { getAdminSession } from "@/lib/auth/guard";
import { getObject } from "@/lib/storage/s3";
import { getMediaRow, isMediaPublic } from "@/lib/storage/media-access";
import type { VariantInfo } from "@/lib/storage/media-service";
import { parseRange, resolveVariant } from "@/lib/storage/upload-rules";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

const PRIVATE_CACHE = "private, no-store";
const BROWSER_CACHE = "public, max-age=60, stale-while-revalidate=300"; // unchanged: what browsers/shared proxies may keep

/**
 * Edge (CDN) caching, for hosts that read CDN-Cache-Control / Vercel-CDN-Cache-Control (Vercel); ignored elsewhere.
 * Only PUBLIC responses ever carry it, so a draft or unpublished upload can never be stored at the edge. Two tiers:
 *  - site assets (source_ref "site:…": the imported marketing-site images) never get unpublished → long, with SWR;
 *  - post media is public only while a published revision references it. Unpublishing a post cannot purge Vercel's edge
 *    (no purge API is wired in), so the window is deliberately short: at most s-maxage + stale-while-revalidate = 5 min.
 * Only non-video responses (no Range header, 200) are edge-cached; video stays on the function path so partial-content (206) responses
 * are never stored under a URL-only cache key. The stable /media/:id/:variant URL is the cache key: a media id is immutable
 * (replacing a file creates a new id), and the cache is varied by nothing a visitor controls.
 */
const EDGE_SITE = "public, s-maxage=31536000, stale-while-revalidate=86400";
const EDGE_POST = "public, s-maxage=240, stale-while-revalidate=60";
const EDGE_OFF = "no-store";

/**
 * GET|HEAD /media/:id/[:variant]  — variant = original | w480 | w960 | w1600 | w2400 (default original).
 * Access: site asset or media referenced by a PUBLISHED revision → anyone; otherwise admin only; otherwise 404
 * (never 403, so existence of unpublished uploads is not revealed). Supports HTTP Range (206) for video seeking.
 */
async function handle(req: Request, { params }: { params: Promise<{ id: string; variant?: string[] }> }, head: boolean) {
  const { id, variant } = await params;
  if (!UUID.test(id) || (variant && variant.length > 1)) return notFound();
  const row = await getMediaRow(id);
  if (!row || row.status !== "ready") return notFound();
  const variants = (row.variants ?? {}) as Record<string, VariantInfo>;
  const chosen = resolveVariant(variant?.[0], variants);
  if (!chosen) return notFound();

  const pub = await isMediaPublic(id);
  if (!pub && !(await getAdminSession())) return notFound();

  const v = chosen === "original" ? null : variants[chosen]!;
  const key = v ? v.key : row.key;
  const size = v ? v.bytes : row.bytes;
  const type = v ? "image/webp" : row.mime;
  const etag = `"${row.id}-${chosen}-${size}"`;
  const baseHeaders: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    ETag: etag,
    "Cache-Control": pub ? BROWSER_CACHE : PRIVATE_CACHE,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    Vary: "Range, Cookie",
  };

  const edge = pub && row.kind !== "video" && !req.headers.has("range") ? (row.sourceRef?.startsWith("site:") ? EDGE_SITE : EDGE_POST) : EDGE_OFF;
  baseHeaders["CDN-Cache-Control"] = edge;
  baseHeaders["Vercel-CDN-Cache-Control"] = edge;
  if (edge !== EDGE_OFF) baseHeaders.Vary = "Range"; // the bytes of a public response do not depend on the visitor's cookies; keep the edge key un-fragmented

  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: baseHeaders });

  const range = parseRange(req.headers.get("range"), size);
  if (range === null) return new Response(null, { status: 416, headers: { ...baseHeaders, "Content-Range": `bytes */${size}` } });
  const status = range ? 206 : 200;
  const headers = { ...baseHeaders, "Content-Length": String(range ? range.end - range.start + 1 : size), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${size}` } : {}) };
  if (head) return new Response(null, { status, headers });
  try {
    const obj = await getObject(key, range ? `bytes=${range.start}-${range.end}` : undefined);
    if (!obj.Body) return notFound();
    return new Response(obj.Body.transformToWebStream(), { status, headers });
  } catch (e) {
    // A missing object is a 404; any other storage failure must not masquerade as one (it is retryable and would be cached as "gone").
    const name = (e as { name?: string }).name;
    if (name === "NoSuchKey" || name === "NotFound") return notFound();
    console.error("media: storage read failed", key, name, (e as Error).message);
    return new Response("Storage unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "2" } });
  }
}

export const GET = (req: Request, ctx: { params: Promise<{ id: string; variant?: string[] }> }) => handle(req, ctx, false);
export const HEAD = (req: Request, ctx: { params: Promise<{ id: string; variant?: string[] }> }) => handle(req, ctx, true);
