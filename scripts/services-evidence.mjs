// Records Services scroll videos + frames. Usage: node scripts/services-evidence.mjs  (server on :3100)
import { chromium } from "@playwright/test";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
const base = process.env.BASE ?? "http://localhost:3100";
const out = process.env.OUT ?? "docs/evidence/services";
mkdirSync(`${out}/frames`, { recursive: true });
const browser = await chromium.launch();

async function session(name, viewport, mobile, fn) {
  const tmp = `${out}/.tmp-${name}`;
  rmSync(tmp, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, recordVideo: { dir: tmp, size: viewport } });
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  await fn(page);
  await ctx.close();
  const f = readdirSync(tmp).find((x) => x.endsWith(".webm"));
  renameSync(`${tmp}/${f}`, `${out}/${name}.webm`);
  rmSync(tmp, { recursive: true, force: true });
}
const range = (page) => page.evaluate(() => {
  const sp = document.querySelector(".pin-spacer");
  const hh = document.querySelector(".site-header").offsetHeight;
  if (sp) return { start: sp.getBoundingClientRect().top + scrollY - hh, len: sp.offsetHeight - document.querySelector(".svc__stage").offsetHeight };
  const s = document.querySelector(".svc__stage");
  return { start: s.getBoundingClientRect().top + scrollY - hh, len: s.offsetHeight };
});
const glide = async (page, from, to, ms) => {
  const steps = Math.round(ms / 16);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    await page.evaluate((y) => window.scrollTo(0, y), from + (to - from) * t);
    await page.waitForTimeout(16);
  }
};

await session("desktop-slow-down", { width: 1440, height: 900 }, false, async (page) => {
  const { start, len } = await range(page);
  await page.waitForTimeout(800);
  await glide(page, start, start + len + 400, 14000);
  await page.waitForTimeout(800);
  // frames from a separate pass for crisp stills
  for (const p of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((y) => window.scrollTo(0, y), start + p * len);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${out}/frames/desktop-${String(p * 100).padStart(3, "0")}.png` });
  }
});
await session("desktop-up", { width: 1440, height: 900 }, false, async (page) => {
  const { start, len } = await range(page);
  await page.evaluate((y) => window.scrollTo(0, y), start + len + 300);
  await page.waitForTimeout(1200);
  await glide(page, start + len + 300, start, 12000);
  await page.waitForTimeout(800);
});
await session("desktop-fast", { width: 1440, height: 900 }, false, async (page) => {
  const { start, len } = await range(page);
  await glide(page, start, start + len + 300, 1500);
  await page.waitForTimeout(1500);
  await glide(page, start + len + 300, start, 1500);
  await page.waitForTimeout(1200);
});
await session("phone-slow", { width: 390, height: 844 }, true, async (page) => {
  const { start } = await range(page);
  const sh = await page.evaluate(() => document.querySelector("#services").offsetHeight);
  await glide(page, 0, start + sh - 700, 14000);
  await page.waitForTimeout(800);
  for (const p of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((y) => window.scrollTo(0, y), start + p * (sh - 844 - 68));
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${out}/frames/phone-${String(p * 100).padStart(3, "0")}.png` });
  }
});
await browser.close();
