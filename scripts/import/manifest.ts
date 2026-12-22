import fs from "node:fs";
import path from "node:path";
import { DIRS } from "./config";
import type { CloneRecord, ManifestBlock, RawBlock, RawMedia, SeoData, Surface, ViewportCapture } from "./types";
import { canonicalUrl, normText, pageSlug, readJson, sha1 } from "./util";

export interface PageCaptures {
  url: string;
  slug: string;
  desktop?: ViewportCapture;
  phone?: ViewportCapture;
}

export function loadCaptures(): PageCaptures[] {
  const out: PageCaptures[] = [];
  if (!fs.existsSync(DIRS.snapshot)) return out;
  for (const slug of fs.readdirSync(DIRS.snapshot).sort()) {
    const dir = path.join(DIRS.snapshot, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    const dp = path.join(dir, "capture.desktop.json");
    const pp = path.join(dir, "capture.phone.json");
    const desktop = fs.existsSync(dp) ? readJson<ViewportCapture>(dp) : undefined;
    const phone = fs.existsSync(pp) ? readJson<ViewportCapture>(pp) : undefined;
    const first = desktop ?? phone;
    if (!first) continue;
    const url = canonicalUrl(first.seo.url) ?? first.seo.url;
    out.push({ url, slug, desktop, phone });
  }
  return out;
}

const keyOf = (b: { selector: string; text: string; href?: string }) => `${b.selector}||${b.text}||${b.href ?? ""}`;

interface Merged {
  raw: RawBlock;
  key: string;
  vis: { desktop: boolean; phone: boolean };
  exists: { desktop: boolean; phone: boolean };
  revealedBy: Set<string>;
  firstOrder: number;
}

/** newDestination: internal absolute URLs become root-relative paths; other schemes/hosts are kept verbatim. */
export function newDestinationFor(hrefAbs: string | undefined, href: string | undefined): string | null | undefined {
  if (!href) return undefined;
  if (href === "#" || href.startsWith("#")) return href;
  const c = hrefAbs ? canonicalUrl(hrefAbs) : null;
  if (c) {
    const u = new URL(c);
    const hash = hrefAbs && hrefAbs.includes("#") ? "#" + hrefAbs.split("#")[1] : "";
    return u.pathname + u.search + hash;
  }
  return hrefAbs ?? href;
}

function surfaceOf(vis: { desktop: boolean; phone: boolean }, exists: { desktop: boolean; phone: boolean }): Surface {
  if (vis.desktop && vis.phone) return "both";
  if (vis.desktop) return "desktop";
  if (vis.phone) return "mobile";
  if (exists.desktop && !exists.phone) return "desktop";
  if (!exists.desktop && exists.phone) return "mobile";
  return "both";
}

export function suspiciousFlags(b: { href?: string; hrefAbs?: string; text: string }): string[] {
  const flags: string[] = [];
  const h = b.hrefAbs ?? b.href ?? "";
  if (/^mailto:/i.test(h) && /(loremips|example\.|test@|info@lorem)/i.test(h)) flags.push("suspicious-destination:placeholder-email");
  if (/^tel:\+?18884567890/.test(h)) flags.push("suspicious-destination:placeholder-phone");
  if (/^mailto:/i.test(h) && /^mailto:[^@]+@/.test(h) && b.text && /@/.test(b.text)) {
    const addr = h.replace(/^mailto:/i, "").split("?")[0]!.toLowerCase();
    if (addr !== normText(b.text).toLowerCase()) flags.push("conflict:link-differs-from-visible-text");
  }
  if (/^tel:/i.test(h) && /\d/.test(b.text)) {
    const d1 = h.replace(/\D/g, "");
    const d2 = b.text.replace(/\D/g, "");
    if (d1 !== d2) flags.push("conflict:link-differs-from-visible-text");
  }
  return flags;
}

function collapseCaptures(page: PageCaptures): { blocks: Merged[]; clones: Array<{ merged: Merged; reason: string; canonical: Merged | null }> } {
  const byUid = new Map<string, Merged>();
  const vps = [
    ["desktop", page.desktop],
    ["phone", page.phone],
  ] as const;
  for (const [vpName, cap] of vps) {
    if (!cap) continue;
    const seen = new Map<string, number>();
    const revealedKeys = new Map<string, string[]>();
    for (const r of cap.reveals) for (const k of r.newlyVisible) revealedKeys.set(k, [...(revealedKeys.get(k) ?? []), r.kind]);
    let lastShared = -1;
    let sub = 0;
    for (const raw of cap.blocks) {
      const base = keyOf(raw);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const uid = `${base}#${n}`;
      let m = byUid.get(uid);
      if (!m) {
        // phone-only blocks are slotted right after the last block shared with the desktop capture
        const fo = vpName === "desktop" ? raw.order : lastShared + 0.001 * ++sub;
        m = { raw, key: uid, vis: { desktop: false, phone: false }, exists: { desktop: false, phone: false }, revealedBy: new Set(), firstOrder: fo };
        byUid.set(uid, m);
      } else if (vpName === "phone") {
        lastShared = m.firstOrder;
        sub = 0;
      }
      m.exists[vpName] = true;
      if (raw.visible) m.vis[vpName] = true;
      for (const k of revealedKeys.get(uid) ?? []) {
        m.revealedBy.add(`${k}@${vpName}`);
        m.vis[vpName] = true;
      }
      if (raw.clone && !m.raw.clone) m.raw = { ...m.raw, clone: raw.clone };
    }
  }
  const all = [...byUid.values()].sort((a, b) => a.firstOrder - b.firstOrder);
  // clone resolution: a structurally-flagged block with an identical non-clone twin is a clone of that twin.
  const twinKey = (b: RawBlock) => `${b.text}||${b.href ?? ""}||${b.attr ?? ""}||${b.tag === "a" && b.emptyLink ? "empty" : "text"}`;
  const canon = new Map<string, Merged>();
  for (const m of all) if (!m.raw.clone) {
    const k = twinKey(m.raw);
    if (!canon.has(k)) canon.set(k, m);
  }
  const blocks0: Merged[] = [];
  const clones: Array<{ merged: Merged; reason: string; canonical: Merged | null }> = [];
  for (const m of all) {
    if (m.raw.clone) {
      const c = canon.get(twinKey(m.raw)) ?? null;
      if (c && c !== m) {
        c.vis.desktop ||= m.vis.desktop;
        c.vis.phone ||= m.vis.phone;
        c.exists.desktop ||= m.exists.desktop;
        c.exists.phone ||= m.exists.phone;
        m.revealedBy.forEach((r) => c.revealedBy.add(r));
        clones.push({ merged: m, reason: m.raw.clone, canonical: c });
        continue;
      }
    }
    blocks0.push(m);
  }
  // carousels/layouts render slightly different DOM per viewport: pair desktop-only with phone-only twins (i-th with i-th)
  const gk = (m: Merged) => `${m.raw.role}||${m.raw.text}||${m.raw.href ?? ""}||${m.raw.ctx}||${m.raw.attr ?? ""}`;
  const dOnly = new Map<string, Merged[]>();
  const pOnly = new Map<string, Merged[]>();
  for (const m of blocks0) {
    if (m.exists.desktop && !m.exists.phone) dOnly.set(gk(m), [...(dOnly.get(gk(m)) ?? []), m]);
    else if (m.exists.phone && !m.exists.desktop) pOnly.set(gk(m), [...(pOnly.get(gk(m)) ?? []), m]);
  }
  const dropped = new Set<Merged>();
  for (const [k, ds] of dOnly) {
    const ps = pOnly.get(k) ?? [];
    for (let i = 0; i < Math.min(ds.length, ps.length); i++) {
      const d = ds[i]!, p = ps[i]!;
      d.vis.phone ||= p.vis.phone;
      d.exists.phone = true;
      p.revealedBy.forEach((r) => d.revealedBy.add(r));
      dropped.add(p);
    }
  }
  const blocks = blocks0.filter((m) => !dropped.has(m));
  return { blocks, clones };
}

function hiddenStateOf(m: Merged): string | undefined {
  const baseVisible = (vp: "desktop" | "phone") => m.vis[vp] && ![...m.revealedBy].some((r) => r.endsWith("@" + vp));
  const anyVisible = m.vis.desktop || m.vis.phone;
  const parts: string[] = [];
  if (m.revealedBy.size) {
    const kinds = new Map<string, Set<string>>();
    for (const r of m.revealedBy) {
      const [k, vp] = r.split("@");
      if (!kinds.has(k!)) kinds.set(k!, new Set());
      kinds.get(k!)!.add(vp!);
    }
    for (const [k, vps] of kinds) parts.push(`revealed-by:${k}(${[...vps].sort().join("+")})`);
  }
  if (!anyVisible) return "css-hidden";
  if (parts.length === 0) return undefined;
  const noBase = !baseVisible("desktop") && !baseVisible("phone");
  void noBase;
  return parts.join(", ");
}

function metaBlocks(page: PageCaptures): ManifestBlock[] {
  const seo: SeoData | undefined = (page.desktop ?? page.phone)?.seo;
  if (!seo) return [];
  const out: ManifestBlock[] = [];
  const add = (sel: string, name: string, text: string | null | undefined) => {
    if (text == null || normText(String(text)) === "") return;
    const t = normText(String(text));
    out.push({
      id: `${page.slug}.meta.${sha1(sel + "|" + t)}`,
      sourceUrl: page.url,
      selector: sel,
      role: "meta",
      text: t,
      surface: "both",
      hiddenState: "head",
      context: "head",
      tag: name,
    });
  };
  add("head > title", "title", seo.title);
  add('head > meta[name="description"]', "description", seo.description);
  for (const [k, v] of Object.entries(seo.og)) {
    if (!/^og:(title|description|site_name|type|locale)$/.test(k)) continue;
    add(`head > meta[property="${k}"]`, k, Array.isArray(v) ? v[0] : v);
  }
  for (const [k, v] of Object.entries(seo.twitter)) {
    if (/^twitter:(title|description)$/.test(k)) add(`head > meta[name="${k}"]`, k, v);
  }
  return out;
}

function mediaRole(m: RawMedia): string {
  switch (m.kind) {
    case "img":
      return "image";
    case "background":
      return "background-image";
    case "inline-svg":
      return "inline-svg";
    case "video":
      return "video";
    case "embed":
      return "embed";
    case "icon":
      return "icon";
    case "social-image":
      return "social-image";
    default:
      return m.kind;
  }
}

export interface BuiltPage {
  slug: string;
  url: string;
  blocks: ManifestBlock[];
  clones: CloneRecord[];
  noTwinCloneFlags: number;
}

/** Text blocks whose anchor is a child of the block element (e.g. h2 > span > a) inherit that anchor's destination. */
function inheritChildAnchors(cap: ViewportCapture | undefined): void {
  if (!cap) return;
  for (const b of cap.blocks) {
    if (b.href !== undefined || !b.text || b.attr) continue;
    const l = cap.links.find((x) => x.href !== null && x.text === b.text && x.selector.startsWith(b.selector + " > "));
    if (l) {
      b.href = l.href ?? undefined;
      b.hrefAbs = l.abs ?? undefined;
    }
  }
}

export function buildPage(page: PageCaptures): BuiltPage {
  inheritChildAnchors(page.desktop);
  inheritChildAnchors(page.phone);
  const { blocks: merged, clones } = collapseCaptures(page);
  const blocks: ManifestBlock[] = [];
  const idCount = new Map<string, number>();
  const uniqueId = (id: string) => {
    const n = (idCount.get(id) ?? 0) + 1;
    idCount.set(id, n);
    return n === 1 ? id : `${id}-${n}`;
  };
  for (const m of merged) {
    const r = m.raw;
    const id = uniqueId(`${page.slug}.${r.role}.${sha1(m.key)}`);
    const b: ManifestBlock = {
      id,
      sourceUrl: page.url,
      selector: r.selector,
      role: r.role,
      text: r.text,
      surface: surfaceOf(m.vis, m.exists),
      context: r.ctx,
      tag: r.tag,
      order: m.firstOrder,
    };
    if (r.renderedText) b.renderedText = r.renderedText;
    if (r.textTransform) b.textTransform = r.textTransform;
    if (r.href !== undefined) {
      b.href = r.href;
      const nd = newDestinationFor(r.hrefAbs, r.href);
      const flags = suspiciousFlags({ href: r.href, hrefAbs: r.hrefAbs, text: r.text });
      if (flags.length) {
        b.flags = flags;
        b.newDestination = null;
      } else if (nd !== undefined) b.newDestination = nd;
    }
    if (r.ariaLabel) b.ariaLabel = r.ariaLabel;
    if (r.attr) b.attr = r.attr;
    const hs = hiddenStateOf(m);
    if (hs) b.hiddenState = hs;
    blocks.push(b);
  }
  // media blocks
  const mediaMerged = new Map<string, { raw: RawMedia; vis: { desktop: boolean; phone: boolean }; idx: number }>();
  const mediaCanon = new Map<string, string>();
  const mediaClones: Array<{ raw: RawMedia; reason: string }> = [];
  for (const [vp, cap] of [["desktop", page.desktop], ["phone", page.phone]] as const) {
    if (!cap) continue;
    const seen = new Map<string, number>();
    for (const m of cap.media) {
      const base = `${m.kind}||${m.selector}||${m.candidates[0] ?? m.svg?.length ?? ""}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const uid = `${base}#${n}`;
      let e = mediaMerged.get(uid);
      if (!e) {
        e = { raw: m, vis: { desktop: false, phone: false }, idx: mediaMerged.size };
        mediaMerged.set(uid, e);
      }
      if (m.visible) e.vis[vp] = true;
    }
  }
  for (const [uid, e] of [...mediaMerged.entries()].sort((a, b) => a[1].idx - b[1].idx)) {
    const m = e.raw;
    const twin = `${m.kind}||${m.candidates[0] ?? ""}||${m.alt ?? ""}||${m.ctx}`;
    if (m.clone && mediaCanon.has(twin)) {
      mediaClones.push({ raw: m, reason: m.clone });
      continue;
    }
    if (!m.clone) mediaCanon.set(twin, uid);
    const id = uniqueId(`${page.slug}.${mediaRole(m)}.${sha1(uid)}`);
    const src = m.srcsetBest?.url ?? m.candidates[0] ?? "";
    const surface = surfaceOf(e.vis, { desktop: !!page.desktop, phone: !!page.phone });
    const b: ManifestBlock = {
      id,
      sourceUrl: page.url,
      selector: m.selector,
      role: mediaRole(m),
      text: m.alt ?? "",
      media: { src, alt: m.alt, width: m.width || undefined, height: m.height || undefined, kind: m.kind, candidates: [...new Set([...(m.srcsetBest ? [m.srcsetBest.url] : []), ...m.candidates])], ...(m.caption ? { caption: m.caption } : {}) },
      surface,
      context: m.ctx,
      tag: m.kind,
    };
    if (m.hrefAbs) {
      b.href = m.href;
      const nd = newDestinationFor(m.hrefAbs, m.href);
      if (nd !== undefined) b.newDestination = nd;
    }
    if (!e.vis.desktop && !e.vis.phone) b.hiddenState = m.ctx === "head" ? "head" : "css-hidden";
    blocks.push(b);
  }
  blocks.push(...metaBlocks(page));

  const cloneRecs: CloneRecord[] = clones.map((c) => ({
    id: `${page.slug}.clone.${sha1(c.merged.key)}`,
    canonicalId: null,
    sourceUrl: page.url,
    selector: c.merged.raw.selector,
    reason: c.reason,
    text: c.merged.raw.text,
    visibleOn: (["desktop", "phone"] as const).filter((v) => c.merged.vis[v]),
  }));
  // resolve canonical ids after blocks have ids
  const byKey = new Map<string, string>();
  merged.forEach((m, i) => { void i; });
  for (const b of blocks) byKey.set(`${b.selector}||${b.text}||${b.href ?? ""}`, b.id);
  clones.forEach((c, i) => {
    if (c.canonical) cloneRecs[i]!.canonicalId = byKey.get(`${c.canonical.raw.selector}||${c.canonical.raw.text}||${c.canonical.raw.href ?? ""}`) ?? null;
  });
  for (const mc of mediaClones) {
    cloneRecs.push({ id: `${page.slug}.clone-media.${sha1(mc.raw.selector + (mc.raw.candidates[0] ?? ""))}`, canonicalId: null, sourceUrl: page.url, selector: mc.raw.selector, reason: mc.reason, text: mc.raw.alt ?? "", visibleOn: [] });
  }
  return { slug: page.slug, url: page.url, blocks, clones: cloneRecs, noTwinCloneFlags: 0 };
}
