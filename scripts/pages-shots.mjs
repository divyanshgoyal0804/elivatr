// Full-page screenshots of every inner page at 390 and 1366 → docs/evidence/pages/. Usage: PORT=3300 node scripts/pages-shots.mjs [slug…]
import { chromium } from "@playwright/test";
const base = `http://localhost:${process.env.PORT ?? 3300}`;
const all = ["about", "work", "case-studies", "portfolio-item/about-intraglobe", "contact", "career", "privacy-policy", "terms-of-service", "brand-identity", "packaging-design", "social-media-marketing", "google-meta-ads", "website-development", "seo", "blum-ice-cream", "whisky-packging-design", "saldah-ad-whisky-packaging", "nasha-nawab-whisky-packging-design", "does-not-exist"];
const only = process.argv.slice(2);
const pages = only.length ? only : all;
const b = await chromium.launch();
for (const w of [390, 1366]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 }, reducedMotion: "reduce" });
  for (const slug of pages) {
    await p.goto(`${base}/${slug}/`, { waitUntil: "networkidle" });
    await p.evaluate(() => document.fonts.ready);
    // load lazy images
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await p.waitForTimeout(400);
    await p.screenshot({ path: `docs/evidence/pages/${slug.replaceAll("/", "_")}-${w}.png`, fullPage: true });
  }
  await p.close();
}
await b.close();
