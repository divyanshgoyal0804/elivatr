import fs from "node:fs";
import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

/**
 * Spec §8.2 matrix over every public route: widths 360–1920, short viewport, reduced motion, no-JS, 200% zoom, touch,
 * keyboard-only traversal, console cleanliness, broken images and CLS. Failures are collected per route so one run
 * reports every offender instead of stopping at the first.
 */

const SERVICES = ["/brand-identity/", "/packaging-design/", "/social-media-marketing/", "/google-meta-ads/", "/website-development/", "/seo/"];
const WORK = ["/blum-ice-cream/", "/chandigarh-sweets-packging-design/", "/fineart-packaging-design/", "/nasha-nawab-whisky-packging-design/", "/saldah-ad-whisky-packaging/", "/saldah-whisky-packging-design/", "/whisky-packging-design/"];
const ARTICLES = ["/how-to-choose-the-right-social-media-marketing-agency-in-noida/", "/social-media-marketing-agency-in-noida-2/"];
const ARCHIVES = ["/blog/", "/category/social-media-marketing/", "/tag/social-media-marketing/", "/tag/social-media-marketing-agency-in-noida/", "/author/elivatr/", "/author/thegauravpy/"];
const PUBLIC_ROUTES = ["/", "/work/", "/about/", "/case-studies/", "/portfolio-item/about-intraglobe/", "/contact/", "/career/", "/privacy-policy/", "/terms-of-service/", ...SERVICES, ...WORK, ...ARTICLES, ...ARCHIVES];

/** /work/ is a wall of project tiles: the live page has no visible copy (only a visually hidden heading), so text is not the readability measure there. */
const IMAGE_ONLY = ["/work/"];
const BENIGN = [/CSS preloaded but not used/i, /Failed to load resource.*(google|gstatic)/i, /google\.com\/maps/i,
  // A prefetch (?_rsc=) of a link to a post another parallel spec has just unpublished/deleted: a transient race on the shared DB, not a page defect.
  /[?&]_rsc=/];

async function go(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForLoadState("load", { timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(250);
}

/** Horizontal overflow of the document, in px (0 = none). */
const overflowPx = (page: Page) =>
  page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth);

/** Headings (h1–h3) in normal flow that overlap another heading's box by more than a few px². */
const headingOverlaps = (page: Page) =>
  page.evaluate(() => {
    const hs = [...document.querySelectorAll<HTMLElement>("main h1, main h2, main h3")].filter((h) => {
      const r = h.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const cs = getComputedStyle(h);
      if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return false;
      // pinned / transformed motion stages overlap by design (Services word vs. panels, hero words)
      if (h.closest(".svc__root, .hero, .cta, [data-motion-layer], .visually-hidden")) return false;
      for (let e: HTMLElement | null = h; e; e = e.parentElement) if (getComputedStyle(e).position === "fixed") return false;
      return true;
    });
    const out: string[] = [];
    for (let i = 0; i < hs.length; i++)
      for (let j = i + 1; j < hs.length; j++) {
        const a = hs[i]!, b = hs[j]!;
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 4 && h > 4) out.push(`"${(a.textContent ?? "").trim().slice(0, 30)}" × "${(b.textContent ?? "").trim().slice(0, 30)}" (${Math.round(w)}×${Math.round(h)})`);
      }
    return out;
  });

const headerUsable = (page: Page) =>
  page.evaluate(() => {
    const vw = innerWidth;
    const header = document.querySelector("header");
    if (!header) return "no header";
    const hr = header.getBoundingClientRect();
    if (hr.width < vw - 20) return `header ${Math.round(hr.width)}px wide in ${vw}px viewport`;
    const vis = (e: Element | null) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width >= 20 && r.height >= 20 && r.left >= -1 && r.right <= vw + 1 && getComputedStyle(e).visibility !== "hidden"; };
    if (vw >= 1024) {
      const links = [...header.querySelectorAll('nav[aria-label="Main"] a.nav-link')];
      return links.length >= 4 && links.every(vis) ? "" : `desktop nav links not all visible (${links.length})`;
    }
    return vis(header.querySelector('button[aria-label="Open menu"]')) ? "" : "mobile menu button not visible";
  });

test.describe("responsive widths", () => {
  for (const width of [360, 390, 768, 1024, 1366, 1920]) {
    test(`${width}px: no horizontal overflow, header usable, headings do not overlap — every route`, async ({ page }) => {
      test.setTimeout(10 * 60_000);
      await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
      const bad: string[] = [];
      for (const route of PUBLIC_ROUTES) {
        await go(page, route);
        const ov = await overflowPx(page);
        if (ov > 1) bad.push(`${route}: horizontal overflow ${ov}px`);
        const hu = await headerUsable(page);
        if (hu) bad.push(`${route}: ${hu}`);
        for (const o of await headingOverlaps(page)) bad.push(`${route}: heading overlap ${o}`);
      }
      expect(bad).toEqual([]);
    });
  }

  test("short viewport 1366×600: no overflow, content reachable, Services falls back to the plain list", async ({ page }) => {
    test.setTimeout(8 * 60_000);
    await page.setViewportSize({ width: 1366, height: 600 });
    const bad: string[] = [];
    for (const route of PUBLIC_ROUTES) {
      await go(page, route);
      const ov = await overflowPx(page);
      if (ov > 1) bad.push(`${route}: overflow ${ov}px`);
      const hu = await headerUsable(page);
      if (hu) bad.push(`${route}: ${hu}`);
      const text = await page.locator("main").innerText();
      if (text.trim().length < 20 && !IMAGE_ONLY.includes(route)) bad.push(`${route}: main has no readable text`);
    }
    await go(page, "/");
    expect(await page.locator(".svc__root[data-enhanced]").count()).toBe(0);
    expect(await page.locator(".svc-panel").first().evaluate((e) => getComputedStyle(e).position)).not.toBe("sticky"); // no sticky stack on a short window
    expect(bad).toEqual([]);
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("every route: content visible without entrance tweens, no pins, no overflow", async ({ page }) => {
    test.setTimeout(8 * 60_000);
    const bad: string[] = [];
    for (const route of PUBLIC_ROUTES) {
      await go(page, route);
      if ((await overflowPx(page)) > 1) bad.push(`${route}: overflow`);
      if (route === "/" && (await page.locator(".svc-panel").first().evaluate((e) => getComputedStyle(e).position)) === "sticky") bad.push(`${route}: services stack is sticky under reduced motion`);
      if ((await page.locator("html.lenis").count()) > 0) bad.push(`${route}: smooth scroll running under reduced motion`);
      const hidden = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("main h1, main h2, main p")].filter((e) => {
          const r = e.getBoundingClientRect();
          if (r.width < 2 || e.closest(".visually-hidden")) return false;
          return Number(getComputedStyle(e).opacity) < 0.5;
        }).map((e) => (e.textContent ?? "").trim().slice(0, 40)),
      );
      if (hidden.length) bad.push(`${route}: transparent text ${JSON.stringify(hidden.slice(0, 3))}`);
    }
    expect(bad).toEqual([]);
  });
});

test.describe("no JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("every route is readable: main carries text and links", async ({ page }) => {
    test.setTimeout(8 * 60_000);
    const bad: string[] = [];
    for (const route of PUBLIC_ROUTES) {
      const res = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      if (res?.status() !== 200) { bad.push(`${route}: HTTP ${res?.status()}`); continue; }
      const len = (await page.locator("main").innerText()).trim().length;
      if (len < 60 && !(IMAGE_ONLY.includes(route) && (await page.locator("main a[href]").count()) >= 6)) bad.push(`${route}: main text only ${len} chars`);
      if ((await page.locator("main h1, main h2").count()) === 0) bad.push(`${route}: no heading in main`);
      if ((await overflowPx(page)) > 1) bad.push(`${route}: overflow without JS`);
    }
    expect(bad).toEqual([]);
  });
});

test.describe("200% zoom", () => {
  const ROUTES = ["/", "/work/", "/brand-identity/", "/contact/", ARTICLES[0]!, "/about/"];
  test.use({ deviceScaleFactor: 2 });
  test("viewport halved (683 CSS px, DPR 2): no overflow, menu reachable and operable", async ({ page }) => {
    test.setTimeout(6 * 60_000);
    await page.setViewportSize({ width: 683, height: 384 });
    const bad: string[] = [];
    for (const route of ROUTES) {
      await go(page, route);
      if ((await overflowPx(page)) > 1) bad.push(`${route}: overflow ${await overflowPx(page)}px`);
      const opener = page.getByRole("button", { name: "Open menu" });
      if (!(await opener.isVisible())) { bad.push(`${route}: menu button not visible at 200%`); continue; }
      await opener.click();
      const dialog = page.getByRole("dialog", { name: "Menu" });
      if (!(await dialog.isVisible())) bad.push(`${route}: menu did not open`);
      else {
        const contact = dialog.getByRole("link", { name: "Contact" }).first();
        await contact.scrollIntoViewIfNeeded();
        const box = await contact.boundingBox();
        if (!box || box.x < 0 || box.x + box.width > 683) bad.push(`${route}: menu link outside viewport`);
      }
      await page.keyboard.press("Escape");
    }
    expect(bad).toEqual([]);
  });

  test("every public route at 683 CSS px / DPR 2 (browser 200% on a 1366 screen): no horizontal overflow", async ({ page }) => {
    test.setTimeout(8 * 60_000);
    await page.setViewportSize({ width: 683, height: 384 });
    const bad: string[] = [];
    for (const route of PUBLIC_ROUTES) {
      await go(page, route);
      const ov = await overflowPx(page);
      if (ov > 1) bad.push(`${route}: overflow ${ov}px`);
    }
    expect(bad).toEqual([]);
  });
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("menu opens by tap, background is inert, links work by tap, closes by tap", async ({ page }) => {
    await go(page, "/");
    await page.getByRole("button", { name: "Open menu" }).tap();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    await expect(dialog).toBeVisible();
    // background (main/footer) is inert while the modal is open
    expect(await page.evaluate(() => [document.querySelector("main"), document.querySelector("footer")].map((e) => (e as HTMLElement | null)?.inert ?? null))).toEqual([true, true]);
    await page.getByRole("button", { name: "Close menu" }).tap();
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => [document.querySelector("main"), document.querySelector("footer")].map((e) => (e as HTMLElement | null)?.inert ?? null))).toEqual([false, false]);
    await page.getByRole("button", { name: "Open menu" }).tap();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "About" }).first().tap();
    await page.waitForURL("**/about/");
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  });

  test("Services submenu expands by tap", async ({ page }) => {
    await go(page, "/");
    await page.getByRole("button", { name: "Open menu" }).tap();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    await dialog.getByRole("button", { name: "Services" }).tap();
    await expect(dialog.getByRole("link", { name: "Brand Identity" })).toBeVisible();
  });
});

test.describe("keyboard only", () => {
  for (const route of ["/", "/brand-identity/", "/contact/"]) {
    test(`${route}: Tab order visits controls, focus is visible and on screen, no trap`, async ({ page }) => {
      test.setTimeout(5 * 60_000);
      await page.setViewportSize({ width: 1366, height: 800 });
      await go(page, route);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const seen = new Set<string>();
      const problems: string[] = [];
      let sameCount = 0, last = "";
      for (let i = 0; i < 160; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(40);
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body || el === document.documentElement) return null;
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none";
          // focus may be shown on a wrapper (e.g. :focus-within / ::after) – accept a focused ancestor ring
          let wrapRing = false;
          for (let p = el.parentElement, n = 0; p && n < 3; p = p.parentElement, n++) { const pc = getComputedStyle(p); if ((pc.outlineStyle !== "none" && parseFloat(pc.outlineWidth) > 0) || pc.boxShadow !== "none") wrapRing = true; }
          const after = getComputedStyle(el, "::after");
          const afterRing = after.content !== "none" && ((after.outlineStyle !== "none" && parseFloat(after.outlineWidth) > 0) || after.boxShadow !== "none" || after.borderTopWidth !== "0px");
          const hidden = r.width === 0 && r.height === 0;
          return { id: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${(el.className?.toString() ?? "").split(" ")[0]}|${(el.textContent ?? "").trim().slice(0, 24) || el.getAttribute("aria-label") || el.getAttribute("href") || ""}`, ring: ring || wrapRing || afterRing, inView: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth, hidden, focusVisible: el.matches(":focus-visible") };
        });
        if (!info) { if (i > 3 && seen.size > 3) break; continue; } // focus left the page (browser UI) → full cycle
        // A cross-origin iframe (the map) keeps `activeElement` on the <iframe> while Tab moves through ITS focusable controls, so a few
        // repeats are normal; how many depends on how much of the embed has loaded. A real trap never leaves it.
        const limit = info.id.startsWith("iframe") ? 40 : 3;
        if (info.id === last) { if (++sameCount >= limit) { problems.push(`trap on ${info.id}`); break; } } else sameCount = 0;
        last = info.id;
        if (seen.has(info.id) && seen.size > 6 && [...seen][0] === info.id) break; // wrapped around to the first stop
        seen.add(info.id);
        if (info.hidden) problems.push(`focus on zero-size element ${info.id}`);
        else {
          if (!info.ring) problems.push(`no visible focus indicator on ${info.id}`);
          if (!info.inView) problems.push(`focused element not on screen after scrollIntoView: ${info.id}`);
        }
      }
      expect(seen.size).toBeGreaterThan(8);
      expect([...new Set(problems)]).toEqual([]);
    });
  }
});

test.describe("console, images, layout shift", () => {
  test("every route: no console errors / hydration warnings, no page errors, no broken images", async ({ page }) => {
    test.setTimeout(10 * 60_000);
    const bad: string[] = [];
    let current = "";
    page.on("console", (m: ConsoleMessage) => {
      if (m.type() !== "error" && m.type() !== "warning") return;
      const t = m.text();
      if (BENIGN.some((r) => r.test(t) || r.test(m.location().url))) return;
      bad.push(`${current}: console.${m.type()}: ${t.slice(0, 200)}`);
    });
    page.on("pageerror", (e) => bad.push(`${current}: pageerror: ${String(e).slice(0, 200)}`));
    page.on("response", (r) => { if (r.status() >= 400 && !BENIGN.some((x) => x.test(r.url()))) bad.push(`${current}: HTTP ${r.status()} ${r.url()}`); });
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 850 });
      for (const route of PUBLIC_ROUTES) {
        current = `${route} @${width}`;
        await go(page, route);
        // Let hydration finish first: flipping `loading` on SSR'd <img>s while React is still hydrating is itself a hydration
        // mismatch (#418) on slower/loaded runs, which is a test artefact rather than a page defect.
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
        // networkidle is not reached on archive pages under load (link prefetches), so also wait for React to have attached.
        await page.waitForFunction(() => Object.keys(document).some((k) => k.startsWith("__reactContainer")) || Object.keys(document.body.firstElementChild ?? {}).some((k) => k.startsWith("__react")), undefined, { timeout: 20_000 }).catch(() => undefined);
        // Root cause of the old #418 flake (confirmed in a dev build, whose diff lists only `loading="lazy"` vs `"eager"`): this test
        // flips `img.loading` on SSR'd images while React is still hydrating. Lenis starts from an effect, i.e. after the root has
        // hydrated, so its `lenis` class on <html> is a reliable "hydration finished" signal on every public route.
        await page.waitForFunction(() => document.documentElement.classList.contains("lenis"), undefined, { timeout: 20_000 }).catch(() => undefined);
        await page.waitForTimeout(400);
        // force lazy images, scroll through, then require every <img> decoded
        await page.evaluate(async () => {
          document.querySelectorAll<HTMLImageElement>("img[loading=lazy]").forEach((i) => { i.loading = "eager"; });
          const h = document.documentElement.scrollHeight;
          for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); }
          window.scrollTo(0, 0);
          await Promise.all([...document.images].map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.addEventListener("load", r); i.addEventListener("error", r); setTimeout(r, 15_000); }))));
        });
        const broken = await page.evaluate(() => [...document.images].filter((i) => i.currentSrc && !i.currentSrc.startsWith("data:") && i.naturalWidth === 0).map((i) => i.currentSrc.slice(-80)));
        if (broken.length) bad.push(`${current}: broken images ${JSON.stringify(broken)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  const CLS_ROUTES = ["/", "/work/", ARTICLES[0]!, "/contact/"];
  const results: Record<string, number> = {};
  for (const [label, vp] of [["desktop-1366", { width: 1366, height: 800 }], ["phone-390", { width: 390, height: 844 }]] as const) {
    test(`CLS < 0.1 (${label})`, async ({ page }) => {
      test.setTimeout(5 * 60_000);
      await page.setViewportSize(vp);
      await page.addInitScript(() => {
        (window as unknown as { __cls: number }).__cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      for (const route of CLS_ROUTES) {
        await go(page, route);
        await page.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += 300) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } await new Promise((r) => setTimeout(r, 800)); });
        const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
        results[`${label} ${route}`] = Math.round(cls * 10000) / 10000;
        expect(cls, `${route} CLS`).toBeLessThan(0.1);
      }
      fs.mkdirSync("docs/evidence", { recursive: true });
      const file = "docs/evidence/cls.json";
      const prev = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, number>) : {};
      fs.writeFileSync(file, JSON.stringify({ ...prev, ...results }, null, 2) + "\n");
    });
  }
});
