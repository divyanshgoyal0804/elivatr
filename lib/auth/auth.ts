import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import * as schema from "@/lib/db/schema";
import { storeKind } from "@/lib/forms/store-config";

export const MIN_PASSWORD_LENGTH = 12;

/**
 * Exact match on the parsed database name: `elivatr_test` or an isolated variant such as `elivatr_test_w2`
 * (lowercase alphanumeric suffix only, so `elivatr_test_prod-x` / `elivatr_prod` never match).
 */
export function isTestDatabase(url: string | undefined): boolean {
  try {
    return !!url && /^\/elivatr_test(_[a-z0-9]+)?$/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function create() {
  const env = getEnv();
  const secure = new URL(env.BETTER_AUTH_URL).protocol === "https:"; // production deploys use an https BETTER_AUTH_URL
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    // Better Auth's built-in limiter stays ON everywhere except the isolated e2e server (several specs sign in at once).
    // Counters live in memory by default (local dev, tests). On serverless every cold instance would start empty, so when a shared
    // store is configured (see lib/forms/store-config.ts) they are kept in the `rate_limit` table of the same database.
    ...(process.env.E2E_DISABLE_AUTH_RATE_LIMIT === "1" && isTestDatabase(process.env.DATABASE_URL)
      ? { rateLimit: { enabled: false } }
      : storeKind() === "memory" ? {} : { rateLimit: { storage: "database" as const } }),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, rateLimit: schema.rateLimit },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true, // admin accounts are created only by scripts/setup-admin.ts
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: false,
    },
    user: { additionalFields: { role: { type: "string", defaultValue: "admin", input: false } } },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
    },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof create>;
const g = globalThis as unknown as { __elivatrAuth?: Auth };

/** Lazy so `next build` does not need secrets. */
export function getAuth(): Auth {
  return (g.__elivatrAuth ??= create());
}
