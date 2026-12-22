import { execFileSync } from "node:child_process";
import fs from "node:fs";

export const ADMIN = { email: "e2e-admin@example.test", name: "E2E Admin", password: "e2e-correct-horse-battery" };
export const FIXTURE_FILE = "test-results/fixtures.json";

export default async function globalSetup() {
  const env = { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test", ADMIN_EMAIL: ADMIN.email, ADMIN_NAME: ADMIN.name, ADMIN_PASSWORD: ADMIN.password };
  const run = (args: string[]) => execFileSync("npx", args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  run(["drizzle-kit", "migrate"]);
  const seeded = run(["tsx", "--conditions=react-server", "tests/e2e/seed.ts"]).trim().split("\n").pop()!;
  run(["tsx", "--conditions=react-server", "scripts/import-posts.ts"]);
  run(["tsx", "--conditions=react-server", "scripts/setup-admin.ts", "--force"]);
  fs.mkdirSync("test-results", { recursive: true });
  fs.writeFileSync(FIXTURE_FILE, seeded);
}
