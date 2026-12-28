// Runs first in `vercel-build` for production. drizzle-kit exits without printing why it could not connect, so name the
// misconfigured variables here. Prints variable names and hosts only, never values.
import postgres from "postgres";

const env = process.env;
const problems = [];
const required = ["DATABASE_URL", "BETTER_AUTH_SECRET", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "SMTP_HOST"];
for (const name of required) if (!env[name]) problems.push(`${name} is not set`);

const isLocal = (host) => /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0)$/i.test(host);
for (const name of ["DATABASE_URL", "S3_ENDPOINT", "SITE_URL", "BETTER_AUTH_URL"]) {
  if (!env[name]) continue;
  let host;
  try { host = new URL(env[name]).hostname; } catch { problems.push(`${name} is not a valid URL`); continue; }
  if (isLocal(host)) problems.push(`${name} points at ${host}, which Vercel cannot reach${name.endsWith("_URL") && name !== "DATABASE_URL" ? " (remove it to use the Vercel domain)" : ""}`);
}
if (env.SMTP_HOST && isLocal(env.SMTP_HOST)) problems.push(`SMTP_HOST is ${env.SMTP_HOST}, which Vercel cannot reach`);

if (!problems.some((p) => p.startsWith("DATABASE_URL"))) {
  const sql = postgres(env.DATABASE_URL, { max: 1, connect_timeout: 15, prepare: false, onnotice: () => {} });
  try { await sql`select 1`; } catch (e) { problems.push(`DATABASE_URL: cannot connect (${e?.code ?? "unknown error"})`); }
  await sql.end({ timeout: 2 }).catch(() => {});
}

if (problems.length) {
  console.error(`\nProduction environment is not ready:\n${problems.map((p) => `  - ${p}`).join("\n")}\n\nFix these in Vercel > Project > Settings > Environment Variables, then redeploy. See docs/production.md, "Deploying on Vercel".\n`);
  process.exit(1);
}
console.log("Production environment OK.");
