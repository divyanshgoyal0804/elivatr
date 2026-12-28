import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5433/db",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  S3_ENDPOINT: "http://localhost:9000",
  S3_BUCKET: "elivatr-media",
  S3_ACCESS_KEY_ID: "a",
  S3_SECRET_ACCESS_KEY: "b",
  SMTP_HOST: "localhost",
  CONTACT_TO: "to@example.com",
  CONTACT_FROM: "from@example.com",
  SITE_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  it("applies defaults", () => {
    const env = parseEnv(base);
    expect(env.S3_REGION).toBe("us-east-1");
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
    expect(env.UPLOAD_MAX_IMAGE_MB).toBe(20);
  });
  it("rejects missing required values", () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: undefined })).toThrow();
  });
  it("falls back to the Vercel domain for the origins, and only on Vercel", () => {
    const bare = { ...base, SITE_URL: undefined, BETTER_AUTH_URL: "" };
    const vercel = { VERCEL: "1", VERCEL_URL: "x-abc.vercel.app", VERCEL_BRANCH_URL: "x-git-dev.vercel.app", VERCEL_PROJECT_PRODUCTION_URL: "elivatr.com" };
    expect(() => parseEnv(bare)).toThrow();
    const prod = parseEnv({ ...bare, ...vercel, VERCEL_ENV: "production" });
    expect([prod.SITE_URL, prod.BETTER_AUTH_URL]).toEqual(["https://elivatr.com", "https://elivatr.com"]);
    expect(parseEnv({ ...bare, ...vercel, VERCEL_ENV: "preview" }).SITE_URL).toBe("https://x-git-dev.vercel.app");
    expect(parseEnv({ ...base, ...vercel, VERCEL_ENV: "production" }).SITE_URL).toBe(base.SITE_URL);
  });
});
