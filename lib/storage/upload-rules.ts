/**
 * Pure upload rules shared by the server routes, the browser client and the tests.
 * No server-only imports here: this file is also bundled into the browser.
 */
export type UploadKind = "image" | "video" | "track";

export const ALLOWED_MIME: Record<UploadKind, readonly string[]> = {
  image: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"],
  video: ["video/mp4", "video/webm"],
  track: ["text/vtt"],
};

export const TRACK_MAX_BYTES = 1 * 1024 * 1024;
export const MULTIPART_THRESHOLD = 100 * 1024 * 1024;
export const PART_SIZE = 16 * 1024 * 1024;
export const PRESIGN_TTL_SECONDS = 15 * 60;
export const VARIANT_WIDTHS = [480, 960, 1600, 2400] as const;

export interface Limits {
  imageMb: number;
  videoMb: number;
}

export type RuleError = { code: "bad_kind" | "bad_type" | "empty" | "too_large" | "bad_name"; message: string };

export function limitBytes(kind: UploadKind, limits: Limits): number {
  if (kind === "image") return Math.floor(limits.imageMb * 1024 * 1024);
  if (kind === "video") return Math.floor(limits.videoMb * 1024 * 1024);
  return TRACK_MAX_BYTES;
}

export const humanSize = (b: number) => (b >= 1024 * 1024 ? `${+(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

export function isUploadKind(k: unknown): k is UploadKind {
  return k === "image" || k === "video" || k === "track";
}

/** Validate what the client DECLARES (the bytes are verified again in /complete). */
export function validateDeclared(
  input: { filename: unknown; mime: unknown; bytes: unknown; kind: unknown },
  limits: Limits,
): { ok: true; kind: UploadKind; mime: string; bytes: number; filename: string } | { ok: false; error: RuleError } {
  const { kind, mime, bytes, filename } = input;
  if (!isUploadKind(kind)) return { ok: false, error: { code: "bad_kind", message: "Unknown upload kind. Use image, video or track." } };
  if (typeof filename !== "string" || !filename.trim() || filename.length > 255) return { ok: false, error: { code: "bad_name", message: "The file needs a name (up to 255 characters)." } };
  if (typeof mime !== "string" || !ALLOWED_MIME[kind].includes(mime.toLowerCase())) {
    const allowed = ALLOWED_MIME[kind].map((m) => m.split("/")[1]).join(", ");
    return { ok: false, error: { code: "bad_type", message: `This file type isn't allowed for ${kind} uploads. Allowed: ${allowed}.` } };
  }
  if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes <= 0) return { ok: false, error: { code: "empty", message: "The file is empty." } };
  const max = limitBytes(kind, limits);
  if (bytes > max) return { ok: false, error: { code: "too_large", message: `The file is ${humanSize(bytes)}, over the ${humanSize(max)} limit for ${kind} uploads.` } };
  return { ok: true, kind, mime: mime.toLowerCase(), bytes, filename };
}

/** Safe object-key segment: ASCII, no path separators, no leading dots, bounded length, extension kept. */
export function sanitiseFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot + 1) : "";
  const clean = (s: string) =>
    s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/\.{2,}/g, ".").replace(/^[-.]+|[-.]+$/g, "");
  const s = clean(stem).slice(0, 80) || "file";
  const e = clean(ext).slice(0, 8).toLowerCase();
  return e ? `${s}.${e}` : s;
}

export function buildKey(now: Date, uuid: string, filename: string): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `uploads/${yyyy}/${mm}/${uuid}/${sanitiseFilename(filename)}`;
}

export const variantKey = (originalKey: string, width: number) => `${originalKey.replace(/\/[^/]*$/, "")}/variants/w${width}.webp`;

/** Widths to generate: only those strictly smaller than the original (the original itself is kept). */
export function variantWidthsFor(originalWidth: number): number[] {
  return VARIANT_WIDTHS.filter((w) => w < originalWidth);
}

/**
 * Resolve the URL variant segment: "original" / undefined → original; "w960" → that variant if it exists,
 * else the original (small images have no larger variants). Anything else → null (404).
 */
export function resolveVariant(segment: string | undefined, available: Record<string, unknown>): "original" | `w${number}` | null {
  if (!segment || segment === "original") return "original";
  if (!/^w(480|960|1600|2400)$/.test(segment)) return null;
  return segment in available ? (segment as `w${number}`) : "original";
}

/** What `file-type` reports must equal the declared mime (m4v is an mp4 flavour). */
export function detectedMatches(declared: string, detected: string | undefined): boolean {
  if (!detected) return false;
  if (declared === "video/mp4") return detected === "video/mp4" || detected === "video/x-m4v";
  return detected === declared;
}

export function isWebVtt(head: Uint8Array): boolean {
  let s = new TextDecoder("utf-8", { fatal: false }).decode(head.subarray(0, 16));
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return /^WEBVTT(?:[ \t\n\r]|$)/.test(s);
}

/** Parse "bytes=a-b" | "bytes=a-" | "bytes=-n" against a size. null → unsatisfiable, undefined → no/ignored header. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | undefined {
  if (!header) return undefined;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return undefined;
  let start: number, end: number;
  if (m[1] === "") {
    const n = Number(m[2]);
    if (n === 0) return null;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (m[1] !== "" && m[2] !== "" && Number(m[1]) > Number(m[2])) return undefined; // RFC 9110: invalid range spec is ignored
  if (start >= size || start > end) return null;
  return { start, end };
}
