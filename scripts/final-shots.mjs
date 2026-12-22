// Full-page screenshots of every public route at 390 and 1366 → docs/evidence/final/. Usage: node scripts/final-shots.mjs (server on :3100)
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.BASE ?? "http://localhost:3100";
const out = process.env.OUT ?? "docs/evidence/final";
mkdirSync(out, { recursive: true });
const sm = await (await fetch(`${base}/sitemap.xml`)).text();
const paths = [...new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname))];
const b = await chromium.launch();
for (const w of [390, 1366]) {
  // reduced motion: pinned/tweened sections render as plain flow so full-page captures show all content
  const p = await b.newPage({ viewport: { width: w, height: 900 }, reducedMotion: "reduce" });
  for (const path of paths) {
    await p.goto(base + path, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await p.waitForLoadState("load", { timeout: 20_000 }).catch(() => {});
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(async () => {
      document.querySelectorAll("img[loading=lazy]").forEach((i) => (i.loading = "eager"));
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); }
      window.scrollTo(0, 0);
    });
    await p.waitForTimeout(500);
    const name = path === "/" ? "home" : path.replace(/^\/|\/$/g, "").replaceAll("/", "_");
    await p.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
  }
  await p.close();
}
await b.close();
console.log(`${paths.length} routes × 2 widths → ${out}`);
