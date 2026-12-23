import "server-only";
import { headers } from "next/headers";
import nodemailer from "nodemailer";
import { getDb } from "@/lib/db/client";
import { deleteObject, getObjectBuffer, headObject } from "@/lib/storage/s3";
import { createNonceStore, makeToken, MAX_AGE_MS, type FormKind, type NonceStore } from "./guard";
import { createRateLimiter, type RateLimiter } from "./ratelimit";
import { pgNonceStore, pgRateLimiter, upstash, type SqlExec } from "./shared-store";
import { storeKind } from "./store-config";
import { SHARED_BUCKET, rateLimitKey } from "./ip";
import type { FormDeps, Mail, ResumeStore } from "./handle";

/**
 * Backend for rate limits and single-use nonces: in-memory by default (local dev, tests), Postgres or Upstash Redis when shared
 * across serverless instances (see store-config.ts). The Better Auth limiter follows the same switch (lib/auth/auth.ts).
 */
const exec: SqlExec = (q) => getDb().execute(q);
function redis() {
  return upstash(process.env.UPSTASH_REDIS_REST_URL!, process.env.UPSTASH_REDIS_REST_TOKEN!);
}
function makeLimiter(name: string, limit: number, windowMs: number): RateLimiter {
  const k = storeKind();
  if (k === "postgres") return pgRateLimiter(exec, { name, limit, windowMs });
  if (k === "upstash") return redis().limiter({ name, limit, windowMs });
  return createRateLimiter({ limit, windowMs });
}

/** 5 submissions / 10 min per identified client; the fallback shared bucket (no trusted proxy) is a global brake of 30. */
function formLimiter(name: string): RateLimiter {
  const perClient = makeLimiter(`${name}`, 5, 10 * 60_000);
  const shared = makeLimiter(`${name}-shared`, 30, 10 * 60_000);
  return { hit: (key, now) => (key === SHARED_BUCKET ? shared.hit(key, now) : perClient.hit(key, now)) };
}
export const contactLimiter = formLimiter("contact");
export const careerLimiter = formLimiter("career");
/** Presigned CV upload URLs: 10 / 10 min per client (a few attempts per submission); shared bucket 60. */
export const resumeUploadLimiter: RateLimiter = (() => {
  const perClient = makeLimiter("career-upload", 10, 10 * 60_000);
  const shared = makeLimiter("career-upload-shared", 60, 10 * 60_000);
  return { hit: (key, now) => (key === SHARED_BUCKET ? shared.hit(key, now) : perClient.hit(key, now)) };
})();

export const formSecret = () => process.env.FORM_SECRET || process.env.BETTER_AUTH_SECRET;
export const newFormToken = (kind: FormKind) => makeToken(formSecret() ?? "unconfigured", kind);

// Single-use tokens: same backend switch as the limiters.
function makeNonceStore(): NonceStore {
  const k = storeKind();
  if (k === "postgres") return pgNonceStore(exec, MAX_AGE_MS);
  if (k === "upstash") return redis().nonces(MAX_AGE_MS);
  return createNonceStore();
}
export const nonceStore = makeNonceStore();

/** CVs live under the private `career/` prefix of the bucket: never served by /media, never public. */
export const resumeStore: ResumeStore = {
  async head(key) {
    const h = await headObject(key);
    return h ? { size: h.size } : null;
  },
  readHead: (key) => getObjectBuffer(key, "bytes=0-15"),
  read: (key) => getObjectBuffer(key),
  remove: (key) => deleteObject(key),
};

export async function clientKey(): Promise<string> {
  const h = await headers();
  return rateLimitKey({ trustProxy: process.env.TRUST_PROXY, xForwardedFor: h.get("x-forwarded-for") });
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
    resumes: kind === "career" ? resumeStore : undefined,
  };
}
