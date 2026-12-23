import { z } from "zod";

/** Source-backed service options of the live contact form (contact.paragraph.* under the services label). */
export const CONTACT_SERVICE_OPTIONS = [
  "Branding & Identity Design",
  "Packaging Design",
  "Social Media Management",
  "Performance Marketing",
  "UI/UX Design",
  "Website Development",
  "Influencer Marketing & UGC Ads",
  "SEO",
] as const;

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;

const text = (max: number) => z.string().trim().max(max, "Too long");
const required = (max: number) => text(max).min(1, "This field is required");

const phone = z
  .string()
  .trim()
  .min(1, "This field is required")
  .max(24, "Too long")
  .regex(/^[+()\d][\d\s().-]{4,}$/, "Enter a valid phone number");

const email = z.string().trim().min(1, "This field is required").max(254, "Too long").email("Enter a valid email address");

export const contactSchema = z.object({
  name: required(200),
  company: text(200).optional().default(""),
  phone,
  email,
  services: z.array(z.enum(CONTACT_SERVICE_OPTIONS)).default([]),
  budget: text(200).optional().default(""),
  link: text(500).optional().default(""),
  message: required(5000),
});
export type ContactInput = z.infer<typeof contactSchema>;

export const careerSchema = z.object({
  name: required(200),
  email,
  phone,
  jobProfile: required(200),
});
export type CareerInput = z.infer<typeof careerSchema>;

export type FieldErrors = Record<string, string>;

export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/* ---------- resume file checks ----------
 * The CV never travels through a server action (Vercel caps request bodies at 4.5 MB): the browser PUTs it straight to a
 * private `career/` prefix in the bucket via a presigned URL, and the action receives only the object key. */
const ALLOWED_EXT = ["pdf", "doc", "docx"] as const;
export type ResumeExt = (typeof ALLOWED_EXT)[number];

export const RESUME_MIME: Record<ResumeExt, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
export const RESUME_PREFIX = "career/";
export const RESUME_UPLOAD_TTL_SECONDS = 10 * 60;

export function resumeExtension(filename: string): ResumeExt | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return (ALLOWED_EXT as readonly string[]).includes(ext) ? (ext as ResumeExt) : null;
}

/** `career/<form-token nonce>/<uuid>.<ext>`: bound to the form token that requested it, nothing client-chosen in the path. */
export const resumeKeyFor = (nonce: string, uuid: string, ext: ResumeExt) => `${RESUME_PREFIX}${nonce}/${uuid}.${ext}`;

/** The extension when `key` is exactly a key issued for this nonce; null otherwise (path tricks, other tokens, other prefixes). */
export function parseResumeKey(key: unknown, nonce: string | null): ResumeExt | null {
  if (typeof key !== "string" || !nonce) return null;
  const m = /^career\/([0-9a-f]{8,64})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|doc|docx)$/.exec(key);
  return m && m[1] === nonce ? (m[2] as ResumeExt) : null;
}

/** Validate what the browser DECLARES before issuing an upload URL. */
export function validateResumeDeclared(input: { filename: unknown; bytes: unknown }): { ok: true; ext: ResumeExt; mime: string; bytes: number } | { ok: false; error: string } {
  const ext = typeof input.filename === "string" && input.filename.length <= 255 ? resumeExtension(input.filename) : null;
  if (!ext) return { ok: false, error: "Upload a PDF, DOC or DOCX file" };
  if (typeof input.bytes !== "number" || !Number.isInteger(input.bytes) || input.bytes <= 0) return { ok: false, error: "The file is empty" };
  if (input.bytes > RESUME_MAX_BYTES) return { ok: false, error: "The file is larger than 5 MB" };
  return { ok: true, ext, mime: RESUME_MIME[ext], bytes: input.bytes };
}

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

/** Magic-byte check: the content must match the extension. */
export function resumeMagicOk(ext: ResumeExt, bytes: Uint8Array): boolean {
  if (ext === "pdf") return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]); // %PDF
  if (ext === "doc") return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // OLE2
  return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]); // docx = zip
}

/** Verify the STORED object (size from HEAD, first bytes from a ranged GET). */
export function validateResume(file: { name: string; size: number }, bytes: Uint8Array): string | null {
  if (file.size <= 0) return "The file is empty";
  if (file.size > RESUME_MAX_BYTES) return "The file is larger than 5 MB";
  const ext = resumeExtension(file.name);
  if (!ext) return "Upload a PDF, DOC or DOCX file";
  if (!resumeMagicOk(ext, bytes)) return "The file content does not match its type";
  return null;
}
