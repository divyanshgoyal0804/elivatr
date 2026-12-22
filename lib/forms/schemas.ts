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

/* ---------- resume file checks ---------- */
const ALLOWED_EXT = ["pdf", "doc", "docx"] as const;
export type ResumeExt = (typeof ALLOWED_EXT)[number];

export function resumeExtension(filename: string): ResumeExt | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return (ALLOWED_EXT as readonly string[]).includes(ext) ? (ext as ResumeExt) : null;
}

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

/** Magic-byte check: the content must match the extension. */
export function resumeMagicOk(ext: ResumeExt, bytes: Uint8Array): boolean {
  if (ext === "pdf") return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]); // %PDF
  if (ext === "doc") return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // OLE2
  return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]); // docx = zip
}

export function validateResume(file: { name: string; size: number }, bytes: Uint8Array): string | null {
  if (file.size > RESUME_MAX_BYTES) return "The file is larger than 5 MB";
  const ext = resumeExtension(file.name);
  if (!ext) return "Upload a PDF, DOC or DOCX file";
  if (!resumeMagicOk(ext, bytes)) return "The file content does not match its type";
  return null;
}
