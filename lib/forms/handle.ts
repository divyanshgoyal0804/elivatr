import { careerSchema, contactSchema, parseResumeKey, validateResume, zodFieldErrors, type FieldErrors } from "./schemas";
import { HONEYPOT_FIELD, TOKEN_FIELD, checkToken, isHoneypotFilled, makeToken, tokenNonce, type FormKind, type NonceStore } from "./guard";
import { FORM_MESSAGES } from "./messages";
import type { RateLimiter } from "./ratelimit";

export interface FormState {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: FieldErrors;
  values?: Record<string, string | string[]>;
  token?: string;
}

export interface Mail {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
}

export interface FormDeps {
  secret: string | undefined;
  /** Recipient for this form. Undefined → honest failure, never a guessed address. */
  to: string | undefined;
  from: string | undefined;
  send: (mail: Mail) => Promise<void>;
  limiter: RateLimiter;
  ip: string;
  kind: FormKind;
  /** Used-nonce store: a token is single-use once a submission succeeds. */
  nonces: NonceStore;
  /** Private storage for uploaded CVs (career form only). Absent → a submitted resume key cannot be honoured. */
  resumes?: ResumeStore;
  now?: number;
}

/** Objects under the private `career/` prefix. */
export interface ResumeStore {
  head(key: string): Promise<{ size: number } | null>;
  /** First bytes only (magic-number check). */
  readHead(key: string): Promise<Uint8Array>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

/** Shared pre-checks: honeypot → signed single-use min-time token → rate limit (only valid tokens count, so junk POSTs cannot exhaust the bucket). Returns a terminal state or null. */
async function gate(fd: FormData, deps: FormDeps): Promise<FormState | null> {
  if (isHoneypotFilled(fd.get(HONEYPOT_FIELD))) {
    // Neutral: look like success to a bot, send nothing.
    return { status: "success", message: FORM_MESSAGES.success };
  }
  if (!deps.secret) return { status: "error", message: FORM_MESSAGES.notConfigured };
  const token = str(fd, TOKEN_FIELD);
  const verdict = await checkToken(deps.secret, token, deps.kind, deps.now, deps.nonces);
  if (verdict === "too-fast") return { status: "error", message: FORM_MESSAGES.tooFast, token };
  if (verdict !== "ok") return { status: "error", message: FORM_MESSAGES.expired };
  if (!(await deps.limiter.hit(deps.ip, deps.now))) return { status: "error", message: FORM_MESSAGES.rateLimited, token };
  return null;
}

async function deliver(deps: FormDeps, token: string, mail: Omit<Mail, "to" | "from">): Promise<FormState> {
  if (!deps.to || !deps.from) return { status: "error", message: FORM_MESSAGES.notConfigured };
  // Claim the nonce BEFORE sending (one atomic claim in the store) so concurrent submissions of the same
  // token cannot both send; release it if the send fails so the person can retry.
  const nonce = tokenNonce(token);
  if (nonce) {
    let won: boolean;
    try {
      won = await deps.nonces.claim(nonce, deps.now);
    } catch (e) {
      console.error("form nonce store unavailable", (e as Error).message);
      return { status: "error", message: FORM_MESSAGES.failure };
    }
    if (!won) return { status: "error", message: FORM_MESSAGES.expired };
  }
  try {
    await deps.send({ ...mail, to: deps.to, from: deps.from });
    // Fresh token for any further submission from the same page.
    return { status: "success", message: FORM_MESSAGES.success, token: deps.secret ? makeToken(deps.secret, deps.kind, deps.now) : undefined };
  } catch {
    if (nonce) await deps.nonces.delete(nonce).catch(() => undefined);
    return { status: "error", message: FORM_MESSAGES.failure };
  }
}

/** Rejected submissions keep what the person typed (and the original token so min-time keeps counting). */
const keep = (s: FormState, values: Record<string, string | string[]>, fd: FormData): FormState =>
  s.status === "error" ? { ...s, values, token: str(fd, TOKEN_FIELD) || s.token } : s;

export async function handleContact(fd: FormData, deps: FormDeps): Promise<FormState> {
  const raw = {
    name: str(fd, "name"),
    company: str(fd, "company"),
    phone: str(fd, "phone"),
    email: str(fd, "email"),
    services: fd.getAll("services").filter((v): v is string => typeof v === "string"),
    budget: str(fd, "budget"),
    link: str(fd, "link"),
    message: str(fd, "message"),
  };
  const stop = await gate(fd, deps);
  if (stop) return keep(stop, raw, fd);
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: FORM_MESSAGES.invalid, fieldErrors: zodFieldErrors(parsed.error), values: raw, token: str(fd, TOKEN_FIELD) };
  }
  const d = parsed.data;
  const text = [
    `Name: ${d.name}`,
    `Company: ${d.company}`,
    `Phone: ${d.phone}`,
    `Email: ${d.email}`,
    `Services: ${d.services.join(", ")}`,
    `Budget: ${d.budget}`,
    `Link: ${d.link}`,
    "",
    d.message,
  ].join("\n");
  const out = await deliver(deps, str(fd, TOKEN_FIELD), { replyTo: d.email, subject: `Project enquiry from ${oneLine(d.name)}`, text });
  return out.status === "error" ? { ...out, values: raw, token: str(fd, TOKEN_FIELD) } : out;
}

export async function handleCareer(fd: FormData, deps: FormDeps): Promise<FormState> {
  const raw = { name: str(fd, "name"), email: str(fd, "email"), phone: str(fd, "phone"), jobProfile: str(fd, "jobProfile") };
  const stop = await gate(fd, deps);
  if (stop) return keep(stop, raw, fd);
  const parsed = careerSchema.safeParse(raw);
  const errors: FieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
  let attachment: { filename: string; content: Buffer } | undefined;
  const resumeKey = str(fd, "resumeKey");
  if (resumeKey) {
    const ext = parseResumeKey(resumeKey, tokenNonce(str(fd, TOKEN_FIELD)));
    const stored = ext && deps.resumes ? await deps.resumes.head(resumeKey).catch(() => null) : null;
    if (!ext || !deps.resumes || !stored) errors.resume = "The upload did not complete. Please choose the file again";
    else try {
      const err = validateResume({ name: `resume.${ext}`, size: stored.size }, await deps.resumes.readHead(resumeKey));
      if (err) {
        errors.resume = err;
        await deps.resumes.remove(resumeKey).catch(() => undefined); // never keep a rejected object
      } else {
        const given = oneLine(str(fd, "resumeName")).replace(/[\\/]/g, "_").slice(0, 120);
        attachment = { filename: given.toLowerCase().endsWith(`.${ext}`) ? given : `resume.${ext}`, content: await deps.resumes.read(resumeKey) };
      }
    } catch (e) {
      console.error("career: could not read the uploaded resume", (e as Error).message);
      errors.resume = "We could not read the uploaded file. Please try again";
    }
  }
  if (!parsed.success || Object.keys(errors).length) {
    return { status: "error", message: FORM_MESSAGES.invalid, fieldErrors: errors, values: raw, token: str(fd, TOKEN_FIELD) };
  }
  const d = parsed.data;
  const text = [`Name: ${d.name}`, `Email: ${d.email}`, `Phone: ${d.phone}`, `Job profile: ${d.jobProfile}`, `Resume: ${attachment ? attachment.filename : "none attached"}`].join("\n");
  const out = await deliver(deps, str(fd, TOKEN_FIELD), { replyTo: d.email, subject: `Job application from ${oneLine(d.name)}`, text, attachments: attachment ? [attachment] : undefined });
  if (out.status === "success" && resumeKey && attachment) await deps.resumes?.remove(resumeKey).catch(() => undefined); // the mail carries it; keep no copy
  return out.status === "error" ? { ...out, values: raw, token: str(fd, TOKEN_FIELD) } : out;
}
