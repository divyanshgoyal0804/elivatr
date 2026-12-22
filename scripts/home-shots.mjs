import { chromium } from "@playwright/test";
const only = process.argv[2] ? [Number(process.argv[2])] : [360, 390, 768, 1024, 1366, 1920];
const b = await chromium.launch();
for (const w of only) {
  const h = w < 768 ? 800 : 900;
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:3100/");
  await p.waitForTimeout(1200);
  const shot = async (name) => { await p.waitForTimeout(900); await p.screenshot({ path: `docs/evidence/home/${name}-${w}.png` }); };
  const at = async (sel, offset = 0) => {
    await p.evaluate(([s, o]) => { const e = document.querySelector(s); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - o); }, [sel, offset]);
  };
  await shot("01-hero-top");
  await at(".hero__stage", 0.45 * h); await shot("02-hero-expanding");
  await at(".hero__stage", 0.1 * h); await shot("03-hero-expanded");
  await at(".studio", 0.3 * h); await shot("04-studio-a");
  await at(".studio", -0.1 * h); await shot("05-studio-b");
  await at(".clients", 0.1 * h); await shot("06-clients");
  const n = await p.locator(".proc-step").count();
  for (let i = 0; i < n; i++) { await at(`.proc-step:nth-child(${i + 1})`, 0.15 * h); await shot(`07-process-${i + 1}`); }
  const t = await p.locator(".work-t").count();
  for (let i = 0; i < t; i++) { await at(`.work-t:nth-child(${i + 1})`, 0.2 * h); await shot(`08-work-${i + 1}`); }
  await at(".tm", 0.1 * h); await shot("09-testimonials");
  await p.getByRole("button", { name: "Next testimonial" }).click(); await shot("09b-testimonials-next");
  const endTop = await p.evaluate(() => { const e = document.querySelector(".home-end__cover"); return e.getBoundingClientRect().bottom + scrollY; });
  await p.evaluate(([y]) => window.scrollTo(0, y), [endTop - h * 0.6]); await shot("10-cta-emerging");
  await p.evaluate(([y]) => window.scrollTo(0, y), [endTop - h * 0.1]); await shot("11-cta-revealed");
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);
  await p.screenshot({ path: `docs/evidence/home/full-${w}.png`, fullPage: true });
  await p.close();
}
await b.close();
