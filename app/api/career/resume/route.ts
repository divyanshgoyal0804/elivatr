import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HONEYPOT_FIELD, checkToken, tokenNonce } from "@/lib/forms/guard";
import { formSecret, clientKey, nonceStore, resumeUploadLimiter } from "@/lib/forms/server";
import { RESUME_UPLOAD_TTL_SECONDS, resumeKeyFor, validateResumeDeclared } from "@/lib/forms/schemas";
import { presignPut } from "@/lib/storage/s3";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const body = z.object({ token: z.string().max(300), filename: z.string().max(300), bytes: z.number(), [HONEYPOT_FIELD]: z.string().max(200).optional() });

/**
 * POST {token, filename, bytes} → a short-lived presigned PUT for ONE private object `career/<token nonce>/<uuid>.<ext>`.
 * Content-Type and Content-Length are part of the signature, so the browser can upload exactly what it declared and nothing else.
 * The bytes are verified again (size + magic number) by the career form action before they are ever emailed.
 * Public endpoint: gated by the signed single-use career form token, the honeypot and a per-client limit. The CV never passes
 * through a Vercel function body (4.5 MB limit).
 */
export async function POST(req: Request) {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return Response.json({ error: "Unsupported request." }, { status: 415, headers: NO_STORE });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400, headers: NO_STORE });
  const d = parsed.data;
  if (d[HONEYPOT_FIELD]?.trim()) return Response.json({ error: "Invalid request." }, { status: 400, headers: NO_STORE });
  const secret = formSecret();
  if (!secret) return Response.json({ error: "Uploads are not available right now." }, { status: 503, headers: NO_STORE });
  // min-time is irrelevant here (the file is picked while the form is being filled); signature, kind, age and "not yet spent" still apply
  if ((await checkToken(secret, d.token, "career", Date.now(), nonceStore, 0)) !== "ok") return Response.json({ error: "This page expired. Reload it and try again." }, { status: 400, headers: NO_STORE });
  if (!(await resumeUploadLimiter.hit(await clientKey()))) return Response.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429, headers: { ...NO_STORE, "Retry-After": "600" } });
  const v = validateResumeDeclared({ filename: d.filename, bytes: d.bytes });
  if (!v.ok) return Response.json({ error: v.error }, { status: 422, headers: NO_STORE });
  const key = resumeKeyFor(tokenNonce(d.token)!, randomUUID(), v.ext);
  try {
    const url = await presignPut(key, v.mime, v.bytes, RESUME_UPLOAD_TTL_SECONDS);
    return Response.json({ key, url, headers: { "Content-Type": v.mime } }, { headers: NO_STORE });
  } catch (e) {
    console.error("career: could not presign", (e as Error).message);
    return Response.json({ error: "Uploads are not available right now." }, { status: 503, headers: NO_STORE });
  }
}
