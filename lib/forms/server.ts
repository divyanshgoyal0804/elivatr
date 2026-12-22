import "server-only";
import { headers } from "next/headers";
import nodemailer from "nodemailer";
import { createRateLimiter } from "./ratelimit";
import { createNonceStore, makeToken, type FormKind } from "./guard";
import { SHARED_BUCKET, rateLimitKey } from "./ip";
import type { FormDeps, Mail } from "./handle";

// Per-instance limiter (see ratelimit.ts): 5 submissions / 10 min per client key (see ip.ts) per form.
/** 5 submissions / 10 min per identified client; the fallback shared bucket (no trusted proxy) is a global brake of 30. */
function formLimiter() {
  const perClient = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
  const shared = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });
  return {
    hit: (key: string, now?: number) => (key === SHARED_BUCKET ? shared.hit(key, now) : perClient.hit(key, now)),
    size: () => perClient.size() + shared.size(),
  };
}
export const contactLimiter = formLimiter();
export const careerLimiter = formLimiter();

export const formSecret = () => process.env.FORM_SECRET || process.env.BETTER_AUTH_SECRET;
export const newFormToken = (kind: FormKind) => makeToken(formSecret() ?? "unconfigured", kind);

// Single-use tokens (per instance, like the limiters).
export const nonceStore = createNonceStore();

export async function clientKey(): Promise<string> {
  const h = await headers();
  return rateLimitKey({ trustProxy: process.env.TRUST_PROXY, xForwardedFor: h.get("x-forwarded-for"), xRealIp: h.get("x-real-ip") });
}

export async function sendMail(mail: Mail): Promise<void> {
  const host = process.env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST is not set");
  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
  });
  await transport.sendMail(mail);
}

export async function baseDeps(kind: "contact" | "career"): Promise<FormDeps> {
  return {
    secret: formSecret(),
    to: (kind === "contact" ? process.env.CONTACT_TO : process.env.CAREER_TO) || undefined,
    from: process.env.CONTACT_FROM || undefined,
    send: sendMail,
    limiter: kind === "contact" ? contactLimiter : careerLimiter,
    ip: await clientKey(),
    kind,
    nonces: nonceStore,
  };
}
