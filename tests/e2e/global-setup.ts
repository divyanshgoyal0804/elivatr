import { execFileSync } from "node:child_process";
import fs from "node:fs";

export const ADMIN = { email: "e2e-admin@example.test", name: "E2E Admin", password: "e2e-correct-horse-battery" };
export const FIXTURE_FILE = "test-results/fixtures.json";

export default async function globalSetup() {
  fs.rmSync(`${process.env.NEXT_DIST_DIR || ".next"}/cache/images`, { recursive: true, force: true }); // stale optimizer entries for re-seeded media ids
  const env = { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test", ADMIN_EMAIL: ADMIN.email, ADMIN_NAME: ADMIN.name, ADMIN_PASSWORD: ADMIN.password };
  const run = (args: string[]) => execFileSync("npx", args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  run(["drizzle-kit", "migrate"]);
  const seeded = run(["tsx", "--conditions=react-server", "tests/e2e/seed.ts"]).trim().split("\n").pop()!;
  run(["tsx", "--conditions=react-server", "scripts/import-posts.ts"]);
  run(["tsx", "--conditions=react-server", "scripts/setup-admin.ts", "--force"]);
  fs.mkdirSync("test-results", { recursive: true });
  fs.writeFileSync(FIXTURE_FILE, seeded);
  await warmImageOptimizer();
}

/**
 * Cold next/image conversions (sharp) saturate the libuv threadpool, which also serves file reads, so under parallel
 * workers even page requests can stall past the test timeout. Crawl the public pages once and pull every optimizer URL
 * in small batches so tests exercise steady-state behaviour (the server also gets a larger UV_THREADPOOL_SIZE).
 */
async function warmImageOptimizer() {
  const base = `http://localhost:${Number(process.env.PORT ?? 3100)}`;
  const sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
  const paths = new Set(["/", "/work/", ...[...sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!)]);
  const urls = new Set<string>();
  for (const path of paths) {
    const html = await (await fetch(base + path)).text().catch(() => "");
    for (const m of html.matchAll(/\/_next\/image\/\?url=[^"\s,]+/g)) urls.add(m[0].replaceAll("&amp;", "&"));
  }
  const list = [...urls];
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(list.slice(i, i + 4).map((u) => fetch(base + u).then((r) => r.arrayBuffer()).catch(() => undefined)));
  }
}
