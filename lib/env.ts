import "server-only";
import { z } from "zod";

const bool = (def: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(def)
    .transform((v) => v === "true");

export const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: bool("true"),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  CONTACT_TO: z.string().email().optional(), // unset → contact form returns an honest failure state
  CAREER_TO: z.string().email().optional(), // unset → career form returns an honest failure state
  FORM_SECRET: z.string().min(16).optional(), // HMAC key for the form min-time token (falls back to BETTER_AUTH_SECRET)
  CONTACT_FROM: z.string().email().optional(),
  SITE_URL: z.string().url(),
  UPLOAD_MAX_IMAGE_MB: z.coerce.number().positive().default(20),
  UPLOAD_MAX_VIDEO_MB: z.coerce.number().positive().default(500),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== "" && v !== undefined),
  );
  return envSchema.parse(cleaned);
}

/** Public origin for absolute metadata URLs (canonicals, og:image). Validated on its own so it does not need every runtime secret. */
export function getSiteUrl(): URL {
  return new URL(z.string().url().parse(process.env.SITE_URL));
}

let cached: Env | undefined;
/** Lazily validated so `next build` does not need runtime secrets. */
export function getEnv(): Env {
  return (cached ??= parseEnv(process.env));
}
