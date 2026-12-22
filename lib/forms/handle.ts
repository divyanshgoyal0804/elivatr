import { careerSchema, contactSchema, validateResume, zodFieldErrors, type FieldErrors } from "./schemas";
import { HONEYPOT_FIELD, TOKEN_FIELD, isHoneypotFilled, makeToken, tokenNonce, verifyToken, type FormKind, type NonceStore } from "./guard";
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
  now?: number;
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

/** Shared pre-checks: honeypot → signed single-use min-time token → rate limit (only valid tokens count, so junk POSTs cannot exhaust the bucket). Returns a terminal state or null. */
function gate(fd: FormData, deps: FormDeps): FormState | null {
  if (isHoneypotFilled(fd.get(HONEYPOT_FIELD))) {
    // Neutral: look like success to a bot, send nothing.
    return { status: "success", message: FORM_MESSAGES.success };
  }
  if (!deps.secret) return { status: "error", message: FORM_MESSAGES.notConfigured };
  const token = str(fd, TOKEN_FIELD);
  const verdict = verifyToken(deps.secret, token, deps.kind, deps.now, deps.nonces);
  if (verdict === "too-fast") return { status: "error", message: FORM_MESSAGES.tooFast, token };
  if (verdict !== "ok") return { status: "error", message: FORM_MESSAGES.expired };
  if (!deps.limiter.hit(deps.ip, deps.now)) return { status: "error", message: FORM_MESSAGES.rateLimited, token };
  return null;
}

async function deliver(deps: FormDeps, token: string, mail: Omit<Mail, "to" | "from">): Promise<FormState> {
  if (!deps.to || !deps.from) return { status: "error", message: FORM_MESSAGES.notConfigured };
  // Claim the nonce BEFORE sending (synchronously with the check) so concurrent submissions of the same
  // token cannot both send; release it if the send fails so the person can retry.
  const nonce = tokenNonce(token);
  if (nonce) {
    if (deps.nonces.has(nonce, deps.now)) return { status: "error", message: FORM_MESSAGES.expired };
    deps.nonces.add(nonce, deps.now);
  }
  try {
    await deps.send({ ...mail, to: deps.to, from: deps.from });
    // Fresh token for any further submission from the same page.
    return { status: "success", message: FORM_MESSAGES.success, token: deps.secret ? makeToken(deps.secret, deps.kind, deps.now) : undefined };
  } catch {
    if (nonce) deps.nonces.delete(nonce);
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
  const stop = gate(fd, deps);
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
  const stop = gate(fd, deps);
  if (stop) return keep(stop, raw, fd);
  const parsed = careerSchema.safeParse(raw);
  const errors: FieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
  let attachment: { filename: string; content: Buffer } | undefined;
  const file = fd.get("resume");
  if (file instanceof File && file.size > 0) {
    const buf = Buffer.from(await file.arrayBuffer());
    const err = validateResume(file, buf.subarray(0, 16));
    if (err) errors.resume = err;
    else attachment = { filename: oneLine(file.name).replace(/[\\/]/g, "_"), content: buf };
  }
  if (!parsed.success || Object.keys(errors).length) {
    return { status: "error", message: FORM_MESSAGES.invalid, fieldErrors: errors, values: raw, token: str(fd, TOKEN_FIELD) };
  }
  const d = parsed.data;
  const text = [`Name: ${d.name}`, `Email: ${d.email}`, `Phone: ${d.phone}`, `Job profile: ${d.jobProfile}`, `Resume: ${attachment ? attachment.filename : "none attached"}`].join("\n");
  const out = await deliver(deps, str(fd, TOKEN_FIELD), { replyTo: d.email, subject: `Job application from ${oneLine(d.name)}`, text, attachments: attachment ? [attachment] : undefined });
  return out.status === "error" ? { ...out, values: raw, token: str(fd, TOKEN_FIELD) } : out;
}
