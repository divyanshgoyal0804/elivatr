import "server-only";
import { headers } from "next/headers";
import nodemailer from "nodemailer";
import { createRateLimiter } from "./ratelimit";
import { makeToken } from "./guard";
import type { FormDeps, Mail } from "./handle";

// Per-instance limiter (see ratelimit.ts): 5 submissions / 10 min / IP per form.
export const contactLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
export const careerLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });

export const formSecret = () => process.env.FORM_SECRET || process.env.BETTER_AUTH_SECRET;
export const newFormToken = () => makeToken(formSecret() ?? "unconfigured");

export async function clientIp(): Promise<string> {
  const h = await headers();
  // Behind a trusted proxy the first x-forwarded-for hop is the client. Without one it can be spoofed
  // (limiter is best-effort); configure the proxy to overwrite this header.
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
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
    ip: await clientIp(),
  };
}
