/**
 * Maps manifest blocks into content/site/*.json.
 * Every public string is emitted as { text, src } where `src` is a manifest block id and `text` is copied
 * from that block, so traceability is mechanical (tests/unit/source-traceability.test.ts enforces it).
 * Selection is by manifest selectors/roles, never by retyping copy.
 */
import fs from "node:fs";
import path from "node:path";
import { DIRS, FILES } from "./config";
import { servicesFinding } from "./report";
import type { ManifestBlock } from "./types";
import { readJson, writeJson } from "./util";

type Ref = { text: string; src: string; textTransform?: string };
type Item = Record<string, unknown>;

export function buildSite(): void {
  const M = readJson<ManifestBlock[]>(FILES.manifest);
  const byId = new Map(M.map((b) => [b.id, b]));
  const used = new Set<string>();
  const out = (rel: string, data: unknown) => writeJson(path.join(DIRS.site, rel), data);
  const must = <T,>(v: T | undefined | null, what: string): T => {
    if (v === undefined || v === null) throw new Error(`build-site: missing ${what}`);
    return v;
  };

  const T = (b: ManifestBlock): Ref => {
    used.add(b.id);
    return { text: b.text, src: b.id, ...(b.textTransform ? { textTransform: b.textTransform } : {}) };
  };
  const dest = (b: ManifestBlock): string | null => (b.newDestination !== undefined ? b.newDestination : (b.href ?? null));
  const link = (b: ManifestBlock): Item => {
    used.add(b.id);
    return { label: T(b), href: dest(b), hrefSrc: b.id, ...(b.flags ? { flags: b.flags } : {}) };
  };
  const media = (b: ManifestBlock): Item => {
    used.add(b.id);
    const o: Item = { text: b.text, src: b.id, path: b.media?.localPath ?? null, kind: b.media?.kind, width: b.media?.width, height: b.media?.height, surface: b.surface };
    if (b.href) {
      o.href = dest(b);
      o.hrefSrc = b.id;
    }
    if (b.hiddenState) o.hiddenState = b.hiddenState;
    return o;
  };
  const item = (b: ManifestBlock): Item => {
    if (b.media) return { role: b.role, ...media(b) };
    used.add(b.id);
    const o: Item = { role: b.role, surface: b.surface };
    if (b.text) {
      o.text = b.text;
      o.src = b.id;
      if (b.textTransform) o.textTransform = b.textTransform;
    }
    if (b.attr) o.kind = b.attr;
    if (b.href !== undefined) {
      o.href = dest(b);
      o.hrefSrc = b.id;
      if (!b.text) o.src = b.id;
    }
    if (b.hiddenState) o.hiddenState = b.hiddenState;
    if (b.flags) o.flags = b.flags;
    return o;
  };

  const pg = (slug: string) => M.filter((b) => b.id.startsWith(slug + "."));
  const ord = (a: ManifestBlock, b: ManifestBlock) => (a.order ?? 1e9) - (b.order ?? 1e9);
  const mainText = (slug: string) => pg(slug).filter((b) => b.context === "main" && !b.media && b.role !== "meta").sort(ord);
  const mainMedia = (slug: string) => pg(slug).filter((b) => b.context === "main" && b.media);
  const container = (b: ManifestBlock) => /^\[data-id="([^"]+)"\]/.exec(b.selector)?.[1] ?? "(none)";

  /** ordered sections: consecutive main blocks sharing an Elementor container (text in DOM order, then media) */
  const sections = (slug: string, filter: (b: ManifestBlock) => boolean = () => true) => {
    const blocks = [...mainText(slug), ...mainMedia(slug)].filter((b) => !used.has(b.id) && filter(b));
    const groups = new Map<string, ManifestBlock[]>();
    for (const b of blocks) groups.set(container(b), [...(groups.get(container(b)) ?? []), b]);
    return [...groups.entries()].map(([c, bs]) => ({ container: c, items: bs.map(item) }));
  };

  const seoOf = (slug: string) => {
    const ms = pg(slug).filter((b) => b.role === "meta");
    const r = (tag: string) => {
      const b = ms.find((x) => x.tag === tag);
      return b ? T(b) : null;
    };
    return { title: r("title"), description: r("description"), ogTitle: r("og:title"), ogDescription: r("og:description"), ogSiteName: r("og:site_name"), ogType: r("og:type"), twitterTitle: r("twitter:title"), twitterDescription: r("twitter:description") };
  };

  // ---------- seo.json ----------
  const pagesFile = readJson<{ pages: Array<{ slug: string; url: string; classification: string; reachableFromHome: boolean }> }>(FILES.pages).pages;
  const seoAll: Record<string, unknown> = {};
  for (const p of pagesFile) {
    const snap = path.join(DIRS.snapshot, p.slug, "seo.json");
    const raw = fs.existsSync(snap) ? (JSON.parse(fs.readFileSync(snap, "utf8")) as { canonical: string | null; robots: string | null; og: Record<string, string | string[] | null> }) : null;
    const img = raw?.og?.["og:image"];
    seoAll[new URL(p.url).pathname] = { ...seoOf(p.slug), canonical: raw?.canonical ?? null, robots: raw?.robots ?? null, ogImage: (Array.isArray(img) ? img[0] : img) ?? null, slug: p.slug, classification: p.classification };
  }
  out("seo.json", { pages: seoAll });

  // ---------- navigation.json ----------
  const home = pg("home");
  const hdr = home.filter((b) => b.context === "header");
  const topRe = /^#menu-main-navigation > li:nth-of-type\((\d+)\) > a > span$/;
  const subRe = /^#menu-main-navigation > li:nth-of-type\((\d+)\) > ul > li:nth-of-type\((\d+)\) > a > span$/;
  const tops = hdr.filter((b) => topRe.test(b.selector)).sort((a, b) => Number(topRe.exec(a.selector)![1]) - Number(topRe.exec(b.selector)![1]));
  const subs = hdr.filter((b) => subRe.test(b.selector)).sort((a, b) => Number(subRe.exec(a.selector)![2]) - Number(subRe.exec(b.selector)![2]));
  const logo = must(home.find((b) => b.context === "header" && b.media && b.href === "https://elivatr.com/"), "header logo");
  const offcanvas = home.filter((b) => b.context === "off-canvas");
  const ocNav = offcanvas.filter((b) => b.role === "nav");
  const wa = home.find((b) => b.context === "whatsapp-widget");
  // click-to-chat URL: recorded by the contacts scan from the Click to Chat plugin variable (no anchor in the DOM)
  const waHref = readJson<{ destinations: Array<{ type: string; value: string }> }>(FILES.contacts).destinations.find((d) => d.type === "whatsapp")?.value ?? null;
  const cta = must(offcanvas.find((b) => b.text === "Schedule a Call"), "off-canvas Schedule a Call");
  out("navigation.json", {
    logo: { ...media(logo), homeHref: "/" },
    /** header tabs in source order; "Services" has href "#" in the source (dropdown toggle) */
    items: tops.map((b) => ({ ...link(b), hasDropdown: b.href === "#" })),
    /** header Services hover dropdown — independent of home.servicesSequence */
    services: subs.map(link),
    cta: link(cta),
    mobileMenu: {
      items: ocNav.filter((b) => /^#menu-main-navigation-\d+ > li:nth-of-type\(\d+\) > a$/.test(b.selector)).map(link),
      services: ocNav.filter((b) => /> ul > li:nth-of-type\(\d+\) > a$/.test(b.selector)).map(link),
      taglines: offcanvas.filter((b) => b.role === "paragraph" || b.role === "title").map(T),
    },
    whatsappWidget: wa ? { label: T(wa), href: waHref } : null,
  });

  // ---------- footer.json ----------
  const ft = home.filter((b) => b.context === "footer");
  const fb = (t: string) => must(ft.find((b) => b.text === t), `footer "${t}"`);
  const tel = fb("+919310766684");
  const mail = fb("hello@elivatr.com");
  out("footer.json", {
    heading: T(fb("Let us know what's on your mind")),
    cta: link(fb("Schedule a Call")),
    contact: {
      phone: { label: T(fb("Phone")), value: T(tel), href: dest(tel), hrefSrc: tel.id, flags: tel.flags },
      email: { label: T(fb("Email")), value: T(mail), href: dest(mail), hrefSrc: mail.id, flags: mail.flags },
      address: { label: T(fb("Address")), value: T(fb("A83, First Floor, Sector 63, Noida 201301")) },
    },
    links: ft.filter((b) => b.role === "footer" && b.href !== undefined && b.text && /\/(blog|case-studies|career|contact|privacy-policy)\/$/.test(dest(b) ?? "")).map(link),
    social: ft.filter((b) => b.role === "link" && b.href && !b.text).map((b) => ({ href: dest(b), hrefSrc: b.id, platform: /instagram/.test(b.href!) ? "instagram" : /linkedin/.test(b.href!) ? "linkedin" : /facebook/.test(b.href!) ? "facebook" : /behance/.test(b.href!) ? "behance" : "other" })),
    legal: T(must(ft.find((b) => b.role === "legal"), "footer legal")),
    wordmark: media(must(ft.find((b) => b.media), "footer wordmark")),
  });

  // ---------- home.json ----------
  const H = mainText("home");
  const hb = (pred: (b: ManifestBlock) => boolean, what: string) => must(H.find(pred), what);
  const sf = servicesFinding(M);
  const panelRe = /mk-moving-services-[0-9a-f]+ > div:nth-of-type\(3\) > div:nth-of-type\((\d+)\) > article > (span|h4|div)$/;
  const servicesSequence = sf.panels.map((_, i) => {
    const parts = home.filter((b) => b.selector.match(panelRe)?.[1] === String(i + 1));
    const part = (tag: string) => must(parts.find((b) => b.selector.match(panelRe)?.[2] === tag), `panel ${i + 1} ${tag}`);
    const lnk = must(home.find((b) => new RegExp(`mk-moving-services-[0-9a-f]+ > div:nth-of-type\\(3\\) > div:nth-of-type\\(${i + 1}\\) > a$`).test(b.selector)), `panel ${i + 1} link`);
    return { number: T(part("span")), title: T(part("h4")), text: T(part("div")), href: dest(lnk), hrefSrc: lnk.id };
  });
  const svcHeads = H.filter((b) => b.text === "Services" && /mk-moving-services/.test(b.selector));
  const homeMedia = mainMedia("home");
  const slideOf = (b: ManifestBlock) => Number(/> div:nth-of-type\((\d+)\) > div(?: > div:nth-of-type\(\d\))?/.exec(b.selector.split("swiper-wrapper").pop() ?? b.selector)?.[1] ?? 0);
  void slideOf;
  // testimonials: DOM order from the desktop capture; unique by quote text (the source repeats slides 12-15)
  const rawHome = readJson<{ blocks: Array<{ selector: string; text: string; role: string; clone: string }> }>(path.join(DIRS.snapshot, "home", "capture.desktop.json")).blocks;
  const manifestBySel = (role: string, selector: string, text: string) => home.find((b) => b.role === role && b.selector === selector && b.text === text);
  const testimonials: Item[] = [];
  const seenT = new Set<string>();
  let cur: { quote: ManifestBlock; attrs: ManifestBlock[]; prefix: string } | null = null;
  const flushT = () => {
    if (!cur) return;
    const img = homeMedia.find((m) => m.selector.startsWith(cur!.prefix + " > div") && m.media?.kind === "img");
    testimonials.push({ quote: T(cur.quote), name: cur.attrs[0] ? T(cur.attrs[0]) : null, title: cur.attrs[1] ? T(cur.attrs[1]) : null, image: img ? media(img) : null });
    cur = null;
  };
  for (const r of rawHome) {
    if (r.clone || (r.role !== "testimonial" && r.role !== "attribution")) continue;
    const mb = manifestBySel(r.role, r.selector, r.text);
    if (!mb) continue;
    if (r.role === "testimonial") {
      flushT();
      if (seenT.has(r.text)) continue;
      seenT.add(r.text);
      cur = { quote: mb, attrs: [], prefix: r.selector.replace(/ > div > div:nth-of-type\(1\) > div$/, "") };
    } else if (cur) cur.attrs.push(mb);
  }
  flushT();
  // remaining testimonial/attribution blocks are repeats of mapped slides or phone-only layout copies
  const mappedTexts = new Set([...seenT]);
  for (const b of H) if ((b.role === "testimonial" || b.role === "attribution") && (mappedTexts.has(b.text) || testimonials.some((t) => [t.name, t.title].some((x) => (x as Ref | null)?.text === b.text)))) used.add(b.id);
  const logoImgs = homeMedia.filter((m) => m.media?.kind === "img" && m.selector.includes('[data-id="26db8f3"]'));
  /** Hero dual slider. Its second swiper (`#swiper-wrapper-30d6b598d3512c52`) repeats work images shown elsewhere, except the
   *  Nasha-Nawab crop, which exists nowhere else on the page: keep that slide, paired with the Chandigarh slide it sat beside. */
  const heroSlider = () => {
    const main = homeMedia.filter((m) => m.selector.includes('[data-id="66c26bca"]') && m.media?.kind === "img").map(media);
    const nasha = homeMedia.find((m) => m.selector.startsWith("#swiper-wrapper-30d6b598d3512c52") && m.media?.kind === "img" && /2025-08-Nasha-Nawab\.webp$/.test(m.media.localPath ?? ""));
    if (nasha) main.splice(2, 0, media(nasha));
    return main;
  };
  const homeObj = {
    hero: { heading: T(H[0]!), subheading: T(H[1]!), slider: heroSlider() },
    core: { label: T(hb((b) => b.text === "At Core", "At Core")), text: T(hb((b) => b.text.startsWith("We’re passionate brand builders"), "core text")), link: link(hb((b) => b.text === "Know Our Culture", "Know Our Culture")) },
    servicesHeading: svcHeads.map((b) => ({ ...T(b), surface: b.surface })),
    /** homepage pinned-stage panels — independent of navigation.services */
    servicesSequence,
    clients: { heading: T(hb((b) => b.text === "Our Clients", "Our Clients")), logos: logoImgs.map(media) },
    testimonialsHeading: T(hb((b) => b.text === "Testimonials", "Testimonials")),
    testimonials,
  };
  // process steps (How we work), work tiles, contact call-to-action, blog card
  const stepHeads = H.filter((b) => b.role === "heading" && /^0[1-4]$/.test(b.text) && !/mk-moving/.test(b.selector));
  const process = {
    heading: T(hb((b) => b.text === "How we work", "How we work")),
    steps: stepHeads.map((n) => {
      const cid = container(n);
      void cid;
      const idx = H.indexOf(n);
      const title = H[idx + 1]!;
      const text = H[idx + 2]!;
      return { number: T(n), title: T(title), text: T(text) };
    }),
  };
  const work = {
    heading: T(hb((b) => b.text === "Our Work", "Our Work")),
    tiles: homeMedia.filter((m) => m.selector.includes('[data-id="385d0de"]') && m.media?.kind === "img" && m.href && !/\.svg$/.test(m.media.localPath ?? "")).map(media),
  };
  const contactCta = {
    heading: T(hb((b) => b.text === "Let’s get in touch", "cta heading")),
    subheading: T(hb((b) => b.text === "HAVE A PROJECT!", "cta sub")),
    text: T(hb((b) => b.text.startsWith("You’re one step closer"), "cta text")),
    button: link(must(M.find((b) => b.id.startsWith("home.") && b.text === "Schedule a Call" && b.context === "main"), "cta button")),
  };
  const blogHeading = T(hb((b) => b.text === "From Our Blog", "From Our Blog"));
  const blogCard = pg("home").filter((b) => b.context === "main" && b.selector.includes('[data-id="b52c7c5"]')).sort(ord).map(item);
  const homeRest = sections("home");
  out("home.json", { ...homeObj, process, work, contactCta, blogHeading, blogCard, sections: homeRest, seo: seoOf("home") });

  // ---------- generic content pages ----------
  const simple = (slug: string, file: string, extra: Item = {}) => {
    out(file, { path: new URL(must(pagesFile.find((p) => p.slug === slug), slug).url).pathname, ...extra, sections: sections(slug), seo: seoOf(slug) });
  };
  simple("about", "about.json");
  simple("career", "career.json");
  simple("privacy-policy", "privacy-policy.json");
  simple("blog", "blog.json");
  for (const s of ["brand-identity", "packaging-design", "social-media-marketing", "google-meta-ads", "website-development", "seo"]) simple(s, `services/${s}.json`);

  // contact: add form description (field labels / destinations are traced through manifest blocks)
  const contactForm = readJson<{ forms: Array<{ method: string | null; actionAbs: string }> }>(path.join(DIRS.snapshot, "contact", "capture.desktop.json")).forms[0];
  simple("contact", "contact.json", { form: contactForm ? { method: contactForm.method, action: contactForm.actionAbs } : null });

  // ---------- work ----------
  const projectSlugs = ["whisky-packging-design", "saldah-whisky-packging-design", "nasha-nawab-whisky-packging-design", "fineart-packaging-design", "chandigarh-sweets-packging-design", "blum-ice-cream"];
  const workTiles = mainMedia("work").filter((b) => b.media?.kind === "img" && b.href).map(media);
  const projects = projectSlugs.map((s) => {
    const rec = must(pagesFile.find((p) => p.slug === s), s);
    const file = `work/${s}.json`;
    simple(s, file);
    return { path: new URL(rec.url).pathname, file, seo: seoOf(s) };
  });
  out("work.json", { path: "/work/", tiles: workTiles, projects: projects.map((p) => ({ path: p.path, file: p.file })), filters: [], sections: sections("work"), seo: seoOf("work") });
  // orphan but real project page (not linked anywhere public): kept for owner decision, not routed
  if (pagesFile.some((p) => p.slug === "saldah-ad-whisky-packaging")) simple("saldah-ad-whisky-packaging", "work/saldah-ad-whisky-packaging.json", { orphan: true });

  // ---------- case studies ----------
  simple("case-studies", "case-studies.json");
  simple("portfolio-item--about-intraglobe", "case-studies/about-intraglobe.json", { legacyPath: "/portfolio-item/project1/" });

  // ---------- terms of service (only when linked from the public site) ----------
  const terms = pagesFile.find((p) => p.slug === "terms-of-service");
  if (terms?.reachableFromHome) simple("terms-of-service", "terms-of-service.json");
  else if (fs.existsSync(path.join(DIRS.site, "terms-of-service.json"))) fs.rmSync(path.join(DIRS.site, "terms-of-service.json"));

  console.log(`[site] wrote content/site (${used.size} manifest blocks referenced)`);
}
