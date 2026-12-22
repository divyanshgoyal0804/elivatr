import "server-only";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { getDb } from "@/lib/db/client";
import { media, type Media } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import {
  abortMultipart, completeMultipart, deleteObject, isNoSuchUpload, getObjectBuffer, headObject, presignGet, presignPart, presignPut, putObject,
} from "./s3";
import { containerMatches, probeVideo } from "./probe";
import {
  ALLOWED_MIME, MULTIPART_THRESHOLD, PART_SIZE, PRESIGN_TTL_SECONDS, detectedMatches, isWebVtt, limitBytes, variantKey, variantWidthsFor,
  type UploadKind,
} from "./upload-rules";

const MAX_INPUT_PIXELS = 100_000_000; // 100 MP: decompression-bomb guard

export const limits = () => ({ imageMb: getEnv().UPLOAD_MAX_IMAGE_MB, videoMb: getEnv().UPLOAD_MAX_VIDEO_MB });

export type VariantInfo = { key: string; width: number; height: number; bytes: number };

export function mediaDto(m: Media) {
  const variants = (m.variants ?? {}) as Record<string, VariantInfo>;
  return {
    id: m.id,
    kind: m.kind,
    mime: m.mime,
    bytes: m.bytes,
    width: m.width,
    height: m.height,
    duration: m.duration,
    filename: m.filename,
    status: m.status,
    error: m.error,
    /** Stable, permission-checked URL (safe to store in documents by id; docs store ids, never URLs). */
    url: `/media/${m.id}/`,
    variants: Object.values(variants).map((v) => v.width).sort((a, b) => a - b),
    createdAt: m.createdAt.toISOString(),
  };
}

export type UploadInstructions =
  | { type: "single"; method: "PUT"; url: string; headers: Record<string, string>; expiresAt: string }
  | { type: "multipart"; partSize: number; parts: Array<{ partNumber: number; url: string; size: number }>; expiresAt: string };

/** Fresh presigned instructions for a pending row (also used by "retry"). */
export async function presignFor(row: Media): Promise<UploadInstructions> {
  const expiresAt = new Date(Date.now() + PRESIGN_TTL_SECONDS * 1000).toISOString();
  if (row.uploadId) {
    const n = Math.ceil(row.bytes / PART_SIZE);
    const parts = await Promise.all(
      Array.from({ length: n }, async (_, i) => {
        const size = i === n - 1 ? row.bytes - PART_SIZE * (n - 1) : PART_SIZE;
        return { partNumber: i + 1, size, url: await presignPart(row.key, row.uploadId!, i + 1, size, PRESIGN_TTL_SECONDS) };
      }),
    );
    return { type: "multipart", partSize: PART_SIZE, parts, expiresAt };
  }
  return {
    type: "single",
    method: "PUT",
    url: await presignPut(row.key, row.mime, row.bytes, PRESIGN_TTL_SECONDS),
    headers: { "Content-Type": row.mime },
    expiresAt,
  };
}

export const useMultipart = (bytes: number) => bytes > MULTIPART_THRESHOLD;

export class UploadFailure extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function deleteAllObjects(row: Media) {
  const variants = Object.values((row.variants ?? {}) as Record<string, VariantInfo>);
  await Promise.allSettled([row.uploadId ? abortMultipart(row.key, row.uploadId) : Promise.resolve(), deleteObject(row.key), ...variants.map((v) => deleteObject(v.key))]);
}

/** Atomically claim a pending row for finalisation. null → someone else holds it or it's already settled. */
export async function claimForProcessing(id: string): Promise<Media | null> {
  // A 'processing' row whose claim is older than 3 minutes belongs to a crashed/abandoned request and is reclaimable.
  const [row] = await getDb()
    .update(media)
    .set({ status: "processing", processingAt: sql`now()` })
    .where(and(eq(media.id, id), or(eq(media.status, "pending"), and(eq(media.status, "processing"), sql`${media.processingAt} < now() - interval '3 minutes'`))))
    .returning();
  return row ?? null;
}

/** Return a claimed row to pending after a transient error (object is kept so the client can retry complete). */
export async function releaseClaim(id: string): Promise<void> {
  await getDb().update(media).set({ status: "pending" }).where(and(eq(media.id, id), eq(media.status, "processing")));
}

/** Mark failed and delete objects — only if the row is still pending/processing, so a finished upload is never destroyed. */
export async function failUpload(row: Media, code: string): Promise<void> {
  const [failed] = await getDb()
    .update(media)
    .set({ status: "failed", error: code, uploadId: null, variants: {} })
    .where(and(eq(media.id, row.id), inArray(media.status, ["pending", "processing"])))
    .returning({ id: media.id });
  if (failed) await deleteAllObjects(row);
}

export async function discardMedia(row: Media): Promise<void> {
  await deleteAllObjects(row);
  await getDb().delete(media).where(eq(media.id, row.id));
}

/** Verify the uploaded bytes and finalise the row. Throws UploadFailure on any mismatch (caller calls failUpload). */
export async function verifyAndFinalise(row: Media, parts?: Array<{ partNumber: number; etag: string }>): Promise<Media> {
  const kind = (row.kind === "poster" ? "image" : row.kind) as UploadKind;
  if (row.uploadId) {
    if (!parts?.length) throw new UploadFailure("missing_parts", "The upload didn't report its parts. Please upload the file again.");
    try {
      await completeMultipart(row.key, row.uploadId, parts);
    } catch (e) {
      // NoSuchUpload: an earlier attempt already assembled it (then the object exists and is verified below)
      if (!isNoSuchUpload(e)) {
        const st = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (!st || st >= 500) throw e; // transient → retryable
        throw new UploadFailure("multipart_failed", "The upload could not be assembled. Please upload the file again.");
      }
    }
  }
  const head = await headObject(row.key);
  if (!head) throw new UploadFailure("missing_object", "The file never reached storage. Please upload it again.");
  if (head.size !== row.bytes) throw new UploadFailure("size_mismatch", "The uploaded file's size doesn't match what was announced.");
  if (head.size > limitBytes(kind, limits())) throw new UploadFailure("too_large", "The file is over the size limit.");

  const first = await getObjectBuffer(row.key, `bytes=0-${Math.min(4099, head.size - 1)}`);
  if (kind === "track") {
    if (!isWebVtt(first)) throw new UploadFailure("bad_content", "This doesn't look like a WebVTT captions file (it must start with WEBVTT).");
  } else {
    const detected = await fileTypeFromBuffer(first);
    if (!detectedMatches(row.mime, detected?.mime) || !ALLOWED_MIME[kind].includes(row.mime)) {
      throw new UploadFailure("bad_content", `The file's contents are ${detected?.mime ?? "not a recognised media type"}, not ${row.mime}. Rename-spoofed files are rejected.`);
    }
  }

  const patch: Partial<Media> = { status: "ready", error: null, uploadId: null };
  if (kind === "image") {
    const buf = await getObjectBuffer(row.key);
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
    try {
      meta = await sharp(buf, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS }).metadata();
      await sharp(buf, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS }).resize(8, 8, { fit: "inside" }).raw().toBuffer(); // proves the image decodes
    } catch {
      throw new UploadFailure("bad_content", "The image is corrupt or could not be read.");
    }
    const swap = (meta.orientation ?? 1) >= 5;
    const width = swap ? meta.height : meta.width;
    const height = swap ? meta.width : meta.height;
    if (!width || !height) throw new UploadFailure("bad_content", "The image has no readable dimensions.");
    patch.width = width;
    patch.height = height;
    const variants: Record<string, VariantInfo> = {};
    if (row.mime !== "image/gif") {
      for (const w of variantWidthsFor(width)) {
        const out = await sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS }).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
        const key = variantKey(row.key, w);
        await putObject(key, out.data, "image/webp");
        variants[`w${w}`] = { key, width: out.info.width, height: out.info.height, bytes: out.data.length };
      }
    }
    patch.variants = variants;
  } else if (kind === "video") {
    try {
      const info = await probeVideo(await presignGet(row.key, 300));
      if (!containerMatches(row.mime, info.formatName)) throw new Error("container");
      patch.width = info.width;
      patch.height = info.height;
      patch.duration = info.duration;
    } catch {
      throw new UploadFailure("bad_content", "The video could not be read. Use a valid MP4 or WebM file.");
    }
  }
  const [updated] = await getDb().update(media).set(patch).where(and(eq(media.id, row.id), eq(media.status, "processing"))).returning();
  if (!updated) throw new UploadFailure("conflict", "This upload was changed by another request.");
  return updated;
}

export async function listMedia(opts: { kind?: UploadKind; before?: Date; limit?: number }) {
  const lim = Math.min(opts.limit ?? 50, 100);
  const where = and(eq(media.status, "ready"), opts.kind ? eq(media.kind, opts.kind) : undefined, opts.before ? lt(media.createdAt, opts.before) : undefined);
  return getDb().select().from(media).where(where).orderBy(desc(media.createdAt)).limit(lim);
}
