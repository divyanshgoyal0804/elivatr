/**
 * Browser upload helper: direct-to-storage presigned upload with progress, cancel and retry.
 *
 *   const media = await uploadMedia(file, { onProgress: (p) => setPct(p.fraction), signal: controller.signal });
 *
 * Flow: POST /api/admin/media/ (validates type/size BEFORE any bytes move) → PUT to the presigned URL(s) via XHR
 * (single, or 16 MB parts when the file is > 100 MB) → POST /api/admin/media/:id/complete/ (server verifies the bytes).
 * Cancelling aborts the XHR and DELETEs the pending row (which aborts the multipart upload server-side).
 * Never store the presigned URLs; documents reference media by id only.
 */
import { ALLOWED_MIME, type UploadKind } from "./upload-rules";

export type UploadErrorCode =
  | "aborted" | "network" | "rejected" | "expired" | "storage" | "verify_failed" | "unsupported" | "unknown";

export class UploadError extends Error {
  constructor(public code: UploadErrorCode, message: string, public serverCode?: string, public retryable = false) {
    super(message);
    this.name = "UploadError";
  }
}

export interface UploadProgress {
  loaded: number;
  total: number;
  /** 0..1 of the bytes sent to storage (finalising on the server is reported via onStage). */
  fraction: number;
}

export interface UploadedMedia {
  id: string;
  kind: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  filename: string | null;
  url: string;
  variants: number[];
}

export interface UploadOptions {
  onProgress?: (p: UploadProgress) => void;
  onStage?: (s: "preparing" | "uploading" | "processing" | "done") => void;
  signal?: AbortSignal;
  /** Automatic retries per request on network errors / 5xx / expired URLs (default 3). */
  retries?: number;
  kind?: UploadKind;
}

type Instructions =
  | { type: "single"; url: string; headers: Record<string, string> }
  | { type: "multipart"; partSize: number; parts: Array<{ partNumber: number; url: string; size: number }> };

const API = "/api/admin/media/";
const JSON_HEADERS = { "Content-Type": "application/json" };
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); rej(new UploadError("aborted", "Upload cancelled.")); }, { once: true });
  });

export function guessKind(file: Pick<File, "type" | "name">): UploadKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type === "text/vtt" || /\.vtt$/i.test(file.name)) return "track";
  return null;
}

export function guessMime(file: Pick<File, "type" | "name">): string {
  if (file.type) return file.type;
  if (/\.vtt$/i.test(file.name)) return "text/vtt";
  return "";
}

async function apiError(res: Response): Promise<UploadError> {
  const j = (await res.json().catch(() => null)) as { error?: string | { code?: string; message?: string } } | null;
  const e = j?.error;
  const message = typeof e === "string" ? e : e?.message;
  if (res.status === 401) return new UploadError("rejected", "Your session has expired. Please sign in again.", "unauthorized");
  if (res.status === 403) return new UploadError("rejected", message ?? "This request was blocked.", "forbidden");
  if (res.status >= 500) return new UploadError("network", message ?? "The server had a problem. Please try again.", undefined, true);
  return new UploadError("rejected", message ?? "The file was rejected.", typeof e === "object" ? e?.code : undefined);
}

function putXhr(url: string, body: Blob, headers: Record<string, string>, signal: AbortSignal | undefined, onProgress: (loaded: number) => void): Promise<{ etag: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve({ etag: xhr.getResponseHeader("ETag") });
      if (xhr.status === 403) return reject(new UploadError("expired", "The upload link expired.", undefined, true));
      reject(new UploadError("storage", "The storage service refused the file.", undefined, xhr.status >= 500));
    };
    xhr.onerror = () => reject(new UploadError("network", "Network problem while uploading.", undefined, true));
    xhr.ontimeout = () => reject(new UploadError("network", "The upload timed out.", undefined, true));
    const onAbort = () => xhr.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    xhr.onabort = () => reject(new UploadError("aborted", "Upload cancelled."));
    xhr.onloadend = () => signal?.removeEventListener("abort", onAbort);
    xhr.send(body);
  });
}

export async function uploadMedia(file: File, opts: UploadOptions = {}): Promise<UploadedMedia> {
  const { signal, onProgress, onStage } = opts;
  const retries = opts.retries ?? 3;
  const kind = opts.kind ?? guessKind(file);
  const mime = guessMime(file);
  if (!kind) throw new UploadError("unsupported", "This file type isn't supported. Use JPEG, PNG, WebP, AVIF, GIF, MP4, WebM or a WebVTT captions file.");
  if (!ALLOWED_MIME[kind].includes(mime)) throw new UploadError("unsupported", `This file type (${mime || "unknown"}) isn't allowed for ${kind} uploads.`);
  if (signal?.aborted) throw new UploadError("aborted", "Upload cancelled.");

  onStage?.("preparing");
  let id: string | null = null;
  const cancelServerSide = () => {
    if (id) void fetch(`${API}${id}/`, { method: "DELETE", keepalive: true }).catch(() => undefined);
  };

  try {
    let res: Response;
    try {
      res = await fetch(API, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ filename: file.name, mime, bytes: file.size, kind }), signal });
    } catch (e) {
      throw signal?.aborted ? new UploadError("aborted", "Upload cancelled.") : new UploadError("network", "Couldn't reach the server. Check your connection.", undefined, true);
    }
    if (!res.ok) throw await apiError(res);
    const created = (await res.json()) as { id: string; upload: Instructions };
    id = created.id;
    let instr = created.upload;

    const refresh = async () => {
      const r = await fetch(`${API}${id}/presign/`, { method: "POST", headers: JSON_HEADERS, body: "{}", signal });
      if (!r.ok) throw await apiError(r);
      instr = ((await r.json()) as { upload: Instructions }).upload;
    };

    // Run `fn` with retry; on retryable failures fetch fresh presigned URLs first.
    const withRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await fn();
        } catch (e) {
          if (!(e instanceof UploadError) || !e.retryable || attempt >= retries) {
            throw e instanceof UploadError && e.retryable ? new UploadError(e.code, `${e.message} Please try again.`, e.serverCode, false) : e;
          }
          await sleep(500 * 2 ** attempt, signal);
          await refresh();
        }
      }
    };

    onStage?.("uploading");
    const report = (loaded: number) => onProgress?.({ loaded, total: file.size, fraction: file.size ? Math.min(1, loaded / file.size) : 1 });
    report(0);
    let parts: Array<{ partNumber: number; etag: string }> | undefined;

    if (instr.type === "single") {
      await withRetry(() => {
        const i = instr as Extract<Instructions, { type: "single" }>;
        return putXhr(i.url, file, i.headers, signal, report);
      });
    } else {
      parts = [];
      let done = 0;
      const total = instr.parts.length;
      for (let n = 1; n <= total; n++) {
        const base = done;
        const out = await withRetry(() => {
          const i = instr as Extract<Instructions, { type: "multipart" }>;
          const p = i.parts.find((x) => x.partNumber === n)!;
          const start = (n - 1) * i.partSize;
          return putXhr(p.url, file.slice(start, start + p.size), {}, signal, (l) => report(base + l));
        });
        if (!out.etag) throw new UploadError("storage", "Storage did not return a part checksum (check the bucket's CORS ExposeHeaders: ETag).");
        parts.push({ partNumber: n, etag: out.etag });
        done += (instr as Extract<Instructions, { type: "multipart" }>).parts[n - 1]!.size;
        report(done);
      }
    }
    report(file.size);

    onStage?.("processing");
    let done: Response | undefined;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        done = await fetch(`${API}${id}/complete/`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(parts ? { parts } : {}), signal });
      } catch {
        if (signal?.aborted) throw new UploadError("aborted", "Upload cancelled.");
        if (attempt >= retries) throw new UploadError("network", "Lost connection while finishing the upload. Please try again.");
        await sleep(500 * 2 ** attempt, signal);
        continue;
      }
      // 409 = another request is finalising this upload; 503 = temporary storage trouble. Both are safe to repeat.
      if ((done.status === 409 || done.status === 503) && attempt < retries) {
        await sleep(Math.max(1000, 500 * 2 ** attempt), signal);
        continue;
      }
      break;
    }
    if (!done) throw new UploadError("network", "Lost connection while finishing the upload.");
    if (done.status === 422) {
      const j = (await done.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      id = null; // server already deleted the object
      throw new UploadError("verify_failed", j?.error?.message ?? "The file failed verification.", j?.error?.code);
    }
    if (!done.ok) throw await apiError(done);
    onStage?.("done");
    return ((await done.json()) as { media: UploadedMedia }).media;
  } catch (e) {
    if (signal?.aborted || (e instanceof UploadError && e.code === "aborted")) {
      cancelServerSide();
      throw e instanceof UploadError ? e : new UploadError("aborted", "Upload cancelled.");
    }
    cancelServerSide(); // don't leave a pending row/multipart behind (orphan cleanup is the safety net)
    if (e instanceof UploadError) throw e;
    throw new UploadError("unknown", "Something went wrong during the upload.");
  }
}
