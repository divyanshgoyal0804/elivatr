// Captures Services stage frames at progress 0/25/50/75/100 (desktop + phone). Usage: node scripts/services-shots.mjs [outDir]
import { chromium } from "@playwright/test";
const out = process.argv[2] ?? "docs/evidence/services/frames";
const base = process.env.BASE ?? "http://localhost:3100";
const browser = await chromium.launch();
async function run(name, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  const range = await page.evaluate(() => {
    const s = document.querySelector("#services");
    const top = s.getBoundingClientRect().top + scrollY;
    const spacer = document.querySelector(".pin-spacer");
    const h = (spacer ?? s).getBoundingClientRect().height;
    return { start: top, len: h - (spacer ? innerHeight - 68 : 0) };
  });
  for (const p of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
    const y = range.start - (name.startsWith("phone") ? 68 : 0) + p * range.len * (name.startsWith("phone") ? 1 : 1);
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${name}-${String(Math.round(p * 100)).padStart(3, "0")}.png` });
  }
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
