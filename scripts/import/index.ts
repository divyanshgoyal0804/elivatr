/**
 * Repeatable source importer: `npm run import:source [-- --reuse] [-- --only=slug,slug] [-- --stage=crawl|build|site]`
 * Reads live https://elivatr.com/ (read-only). Never submits forms.
 */
import fs from "node:fs";
import path from "node:path";
import { importAssets, type AssetRequest, type AssetsFile } from "./assets";
import { classifyAll, lightFetch } from "./classify";
import { scanContacts } from "./contacts";
import { crawl, discoverSitemaps, type SitemapEntry } from "./crawl";
import { DIRS, FILES, ORIGIN } from "./config";
import { buildPage, loadCaptures } from "./manifest";
import { importPosts } from "./posts";
import { writeReport } from "./report";
import type { CloneRecord, ManifestBlock } from "./types";
import { canonicalUrl, readJson, writeJson, exists } from "./util";

const args = process.argv.slice(2);
const flag = (n: string) => args.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const has = (n: string) => args.includes(`--${n}`);
const stage = flag("stage") ?? "all";

/** A dated snapshot is the frozen baseline: never overwrite it silently. */
function guardSnapshot() {
  if (has("reuse") || has("force") || !fs.existsSync(DIRS.snapshot) || fs.readdirSync(DIRS.snapshot).length === 0) return;
  console.error(`Refusing to overwrite the existing snapshot ${path.relative(process.cwd(), DIRS.snapshot)}.\nUse --reuse to rebuild from it, change SNAPSHOT_DATE for a new snapshot, or pass --force to re-crawl into it.`);
  process.exit(1);
}

async function stageCrawl(): Promise<SitemapEntry[]> {
  guardSnapshot();
  const entries = await discoverSitemaps();
  console.log(`[sitemaps] ${entries.length} entries`);
  const seeds = entries.filter((e) => e.type === "page" || e.type === "post").map((e) => e.url);
  const only = flag("only")?.split(",");
  const res = await crawl({ seeds, only, reuse: has("reuse"), limit: flag("limit") ? Number(flag("limit")) : undefined });
  console.log(`[crawl] ${res.size} pages -> ${DIRS.snapshot}`);
  return entries;
}

async function stageBuild(): Promise<void> {
  const sm = readJson<{ entries: SitemapEntry[] }>(FILES.sitemaps);
  const pages = loadCaptures();
  console.log(`[build] ${pages.length} captured pages`);
  const built = pages.map(buildPage);
  const blocks: ManifestBlock[] = built.flatMap((b) => b.blocks);
  const clones: CloneRecord[] = built.flatMap((b) => b.clones);

  const { pageRecords, orphans } = await classifyAll(sm.entries, pages);

  // pagination / archive probes (read-only GETs)
  const pagination: Array<{ url: string; status: number; note: string }> = [];
  for (const u of ["/blog/page/2/", "/case-studies/page/2/", "/work/page/2/", "/category/social-media-marketing/page/2/"]) {
    const r = await lightFetch(`${ORIGIN}${u}`);
    pagination.push({ url: `${ORIGIN}${u}`, status: r.status, note: r.status === 200 ? `HTTP 200 but ${u.startsWith("/category") ? "archive" : "static WordPress page"}: no pagination controls are rendered, treated as non-paginated (${r.title})` : "no second page (not found)" });
  }
  const pageLinks = pages.flatMap((p) => [p.desktop, p.phone].flatMap((c) => c?.links ?? [])).filter((l) => l.abs && /\/page\/\d+\/?$/.test(l.abs));
  if (pageLinks.length) pagination.push({ url: pageLinks[0]!.abs!, status: 200, note: `${pageLinks.length} pagination link(s) found in rendered pages` });
  else pagination.push({ url: "(rendered pages)", status: 0, note: "no pagination links found in any rendered page (desktop+phone)" });

  const posts = await importPosts(pages, blocks);

  // assets: manifest media + post media
  const reqs: AssetRequest[] = [];
  for (const b of blocks) if (b.media?.candidates?.length) reqs.push({ ownerId: b.id, kind: b.media.kind, candidates: b.media.candidates });
  for (const p of posts) {
    if (p.featuredImage) reqs.push({ ownerId: `post:${p.slug}:featured`, kind: "post-featured", candidates: [p.featuredImage.src] });
    p.inlineMedia.forEach((m, i) => reqs.push({ ownerId: `post:${p.slug}:inline:${i}`, kind: "post-inline", candidates: [m.src] }));
  }
  // inline <svg> logos
  const assets: AssetsFile = await importAssets(reqs);

  // write local paths back to blocks / posts
  const byOwner = new Map<string, (typeof assets.assets)[number]>();
  for (const a of assets.assets) for (const o of a.usedBy) byOwner.set(o, a);
  for (const b of blocks) {
    const a = byOwner.get(b.id);
    if (b.media && a) {
      b.media.localPath = a.publicPath ?? undefined;
      b.media.assetId = a.id;
      if (!b.media.width && a.width) b.media.width = a.width;
      if (!b.media.height && a.height) b.media.height = a.height;
    }
  }
  const postsFile = readJson<{ posts: Array<Record<string, unknown>> }>(FILES.posts);
  for (const p of postsFile.posts as unknown as Array<{ slug: string; featuredImage: { localPath?: string; assetId?: string } | null; inlineMedia: Array<{ localPath?: string; assetId?: string }> }>) {
    const f = byOwner.get(`post:${p.slug}:featured`);
    if (p.featuredImage && f) {
      p.featuredImage.localPath = f.publicPath;
      p.featuredImage.assetId = f.id;
    }
    p.inlineMedia.forEach((m, i) => {
      const a = byOwner.get(`post:${p.slug}:inline:${i}`);
      if (a) {
        m.localPath = a.publicPath;
        m.assetId = a.id;
      }
    });
  }
  writeJson(FILES.posts, postsFile);

  writeJson(FILES.manifest, blocks);
  writeJson(FILES.clones, clones);

  const contacts = scanContacts(pages, blocks);
  const extraGaps: string[] = [];
  for (const p of pages) {
    for (const [vp, cap] of [["desktop", p.desktop], ["phone", p.phone]] as const) {
      if (!cap) extraGaps.push(`${p.url}: ${vp} capture missing`);
      else for (const e of cap.errors) extraGaps.push(`${p.url} @${vp}: ${e}`);
    }
  }
  const noTwin = new Map<string, number>();
  for (const c of clones) if (!c.canonicalId && !c.id.includes(".clone-media.")) noTwin.set(c.sourceUrl, (noTwin.get(c.sourceUrl) ?? 0) + 1);
  const sitemapCounts = [...sm.entries.reduce((m, e) => m.set(e.type, (m.get(e.type) ?? 0) + 1), new Map<string, number>()).entries()] as Array<[string, number]>;
  const imgNoAlt = blocks.filter((b) => b.media?.kind === "img" && !b.media.alt).length;
  extraGaps.push(`Header/footer wordmark is a raster PNG on the source site (Elivatr-Logo-Black-1.png / -3.png); no SVG exists in the rendered page or uploads that we could find.`);
  extraGaps.push(`${imgNoAlt} <img> blocks have no alt text in the source (kept as empty text; not invented). Work tiles have no visible titles or captions on /work/ and the home Our Work strip.`);
  extraGaps.push(`Off-canvas (mobile menu) panel: opened by click at 390px and screenshotted (states/); its nested Services submenu was not expanded in the capture, so those items carry hiddenState css-hidden on mobile although they are the same six links as the desktop dropdown.`);
  extraGaps.push(`Elementor carousels: home testimonials repeat the first four entries as slides 12-15 in the source DOM (authored, not Swiper clones); the 11 unique testimonials are mapped, order = DOM order of non-clone slides. Client logo marquee contains Swiper loop clones (recorded in clones.json).`);
  extraGaps.push(`No video elements or file downloads (PDF) were found on any snapshotted page; the contact page embeds a Google Maps iframe (recorded as embed, not downloaded).`);
  extraGaps.push(`The testimonials section on the home page uses a stock Unsplash photograph as its background image (robin-spielmann-591331-unsplash.jpg), imported as a source asset only; flag for design before reuse.`);
  const needsOwner: string[] = [
    ...contacts.flags.map((f) => `Contact: ${f}`),
    `Contact page visible email "hello@livatr.com" (missing "e") differs from the footer "hello@elivatr.com"; the contact recipient is never guessed — supply the real recipient via env.`,
    `Footer/off-canvas phone and email text link to tel:+18884567890 and mailto:info@loremips.com (theme placeholder data). Visible text (+919310766684, hello@elivatr.com) is used instead; owner to confirm.`,
    `Phone is shown in four formats (+919310766684, +91 9310766684, +91 9310 766 684, +91 93107 66684) and WhatsApp click-to-chat uses 919310766684; confirm the canonical display format.`,
    `/terms-of-service/ is a real page in the sitemap but not linked anywhere on the public site: confirm whether it should be published and linked (currently NOT mapped to content/site).`,
    `/saldah-ad-whisky-packaging/ is a real project page in the sitemap but not linked from Work/home: confirm whether it should be public (mapped as work/saldah-ad-whisky-packaging.json with orphan:true).`,
    `/portfolio-item/brand-identity/ and /portfolio-item/brand-identity-2/ look like real (non-demo) portfolio items but are not linked: confirm.`,
    `Privacy policy contains WordPress default "Suggested text:" boilerplate verbatim; owner to supply the intended policy (we preserve the source as-is).`,
    `Footer legal line reads "Elivatr© 2022-2025, All Right Reserved" (preserved verbatim).`,
    `Case study "Read More" links to /portfolio-item/project1/, a 301 to /portfolio-item/about-intraglobe/; the new site keeps a one-hop redirect.`,
    `Second blog post: REST exposes no featured image (featured_media 7154 not retrievable); Yoast og:image used as featured image. Authors differ between posts ("Elivatr" vs "Elivatr Creative Agency").`,
    `Vector (SVG) wordmark not available; only PNG on source.`,
  ];
  writeReport({ pages, pageRecords, orphans, blocks, clones, assets, posts, contacts, sitemapCounts, extraGaps, pagination, needsOwner });
  console.log(`[build] manifest ${blocks.length} blocks, clones ${clones.length}, assets ${assets.assets.length}, failures ${assets.failures.length}`);
}

async function main() {
  if (stage === "all" || stage === "crawl") await stageCrawl();
  else if (!exists(FILES.sitemaps)) await discoverSitemaps();
  if (stage === "all" || stage === "build") await stageBuild();
  if (stage === "all" || stage === "site") {
    const { buildSite } = await import("./build-site");
    buildSite();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
void fs;
void path;
void canonicalUrl;
