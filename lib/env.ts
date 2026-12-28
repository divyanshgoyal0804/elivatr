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

type EnvSource = Record<string, string | undefined>;

/**
 * SITE_URL / BETTER_AUTH_URL when they are not set on Vercel: the project's production domain, or the preview's own URL
 * (Vercel system variables, bare hosts without a scheme). Explicit values always win; elsewhere this returns undefined.
 */
function vercelOrigin(source: EnvSource): string | undefined {
  const host = source.VERCEL_ENV === "production" ? source.VERCEL_PROJECT_PRODUCTION_URL || source.VERCEL_URL : source.VERCEL_BRANCH_URL || source.VERCEL_URL;
  return host ? `https://${host}` : undefined;
}

export const resolveSiteUrl = (source: EnvSource): string | undefined => source.SITE_URL || vercelOrigin(source);

export function parseEnv(source: EnvSource): Env {
  const siteUrl = resolveSiteUrl(source);
  const cleaned = Object.fromEntries(
    Object.entries({ ...source, SITE_URL: siteUrl, BETTER_AUTH_URL: source.BETTER_AUTH_URL || (source.VERCEL ? siteUrl : undefined) }).filter(([, v]) => v !== "" && v !== undefined),
  );
  return envSchema.parse(cleaned);
}

/** Public origin for absolute metadata URLs (canonicals, og:image). Validated on its own so it does not need every runtime secret. */
export function getSiteUrl(): URL {
  return new URL(z.string().url().parse(resolveSiteUrl(process.env)));
}

let cached: Env | undefined;
/** Lazily validated so `next build` does not need runtime secrets. */
export function getEnv(): Env {
  return (cached ??= parseEnv(process.env));
}
