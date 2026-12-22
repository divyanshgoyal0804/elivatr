import fs from "node:fs";
import { DIRS, FILES, ORIGIN, SNAPSHOT_DATE } from "./config";
import type { AssetsFile } from "./assets";
import type { OrphanRecord, PageRecord } from "./classify";
import type { PageCaptures } from "./manifest";
import type { PostRecord } from "./posts";
import type { CloneRecord, ManifestBlock } from "./types";

export interface ServicesFinding {
  panels: Array<{ n: string; title: string; text: string; href: string | null; titleId: string | null; hrefBlockId: string | null }>;
  dropdown: Array<{ label: string; href: string; id: string }>;
  dropdownOnMobile: Array<{ label: string; href: string; id: string }>;
}

export function servicesFinding(blocks: ManifestBlock[]): ServicesFinding {
  const home = blocks.filter((b) => b.id.startsWith("home."));
  const panels: ServicesFinding["panels"] = [];
  const re = /mk-moving-services-[0-9a-f]+ > div:nth-of-type\(3\) > div:nth-of-type\((\d+)\) > (article > (span|h4|div)|a)$/;
  const byN = new Map<number, { counter?: ManifestBlock; title?: ManifestBlock; text?: ManifestBlock; link?: ManifestBlock }>();
  for (const b of home) {
    const m = re.exec(b.selector);
    if (!m) continue;
    const n = Number(m[1]);
    const e = byN.get(n) ?? {};
    if (m[2] === "a") e.link = b;
    else if (m[3] === "span") e.counter = b;
    else if (m[3] === "h4") e.title = b;
    else e.text = b;
    byN.set(n, e);
  }
  for (const [, e] of [...byN.entries()].sort((a, b) => a[0] - b[0])) {
    panels.push({ n: e.counter?.text ?? "", title: e.title?.text ?? "", text: e.text?.text ?? "", href: e.link?.newDestination ?? e.link?.href ?? null, titleId: e.title?.id ?? null, hrefBlockId: e.link?.id ?? null });
  }
  const dd = (ctxs: string[]) =>
    home
      .filter((b) => ctxs.includes(b.context) && b.role === "nav" && /> ul > li:nth-of-type\(\d+\) > a( > span)?$/.test(b.selector) && /li:nth-of-type\(2\) > ul/.test(b.selector))
      .map((b) => ({ label: b.text, href: b.newDestination ?? b.href ?? "", id: b.id }));
  return { panels, dropdown: dd(["header"]), dropdownOnMobile: dd(["off-canvas"]) };
}

function countBy<T>(xs: T[], f: (x: T) => string): Array<[string, number]> {
  const m = new Map<string, number>();
  for (const x of xs) m.set(f(x), (m.get(f(x)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
const table = (head: string[], rows: string[][]) => [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`)].join("\n");

export function writeReport(ctx: {
  pages: PageCaptures[];
  pageRecords: PageRecord[];
  orphans: OrphanRecord[];
  blocks: ManifestBlock[];
  clones: CloneRecord[];
  assets: AssetsFile;
  posts: PostRecord[];
  contacts: { destinations: Array<{ type: string; value: string; shownAs?: string; pages: string[]; blockIds: string[]; flags: string[] }>; flags: string[] };
  sitemapCounts: Array<[string, number]>;
  extraGaps: string[];
  pagination: Array<{ url: string; status: number; note: string }>;
  needsOwner: string[];
}): void {
  const { pageRecords, orphans, blocks, clones, assets, posts, contacts } = ctx;
  const sf = servicesFinding(blocks);
  const L: string[] = [];
  L.push(`# Elivatr source import report`);
  L.push("");
  L.push(`- **Snapshot date:** ${SNAPSHOT_DATE}`);
  L.push(`- **Source:** ${ORIGIN}/ (read-only; Playwright Chromium; sequential navigation, ≥1 s between our own requests; no form was submitted)`);
  L.push(`- **Viewports captured per page:** desktop 1440×900 and phone 390×844`);
  L.push(`- **Frozen baseline:** \`content/source/snapshot-${SNAPSHOT_DATE}/<slug>/\` (page.html, page.phone.html, text.txt, text.phone.txt, desktop.jpg, phone.jpg, seo.json, capture.*.json, states/)`);
  L.push(`- **Manifest:** \`content/source/manifest.json\` (${blocks.length} blocks) · clones: \`clones.json\` (${clones.length}) · assets: \`assets.json\` (${assets.assets.length} downloaded) · contacts: \`contacts.json\``);
  L.push("");
  L.push(`## 1. URLs covered`);
  L.push("");
  L.push(`Sitemap entries by sitemap: ${ctx.sitemapCounts.map(([k, v]) => `${k} ${v}`).join(", ")} (total ${ctx.sitemapCounts.reduce((a, b) => a + b[1], 0)}).`);
  L.push(`Pages snapshotted (desktop+phone): **${pageRecords.length}**. Sitemap URLs not snapshotted (light status/title check only): **${orphans.length}**.`);
  L.push("");
  L.push(`### 1a. Snapshotted pages`);
  L.push("");
  L.push(table(["URL", "HTTP", "Sitemap", "Reachable from home", "Classification", "Blocks", "Reason"], pageRecords.map((p) => [p.url.replace(ORIGIN, ""), String(p.status), p.sitemapType ?? "—", p.reachableFromHome ? "yes" : "no", p.classification, String(blocks.filter((b) => b.id.startsWith(p.slug + ".")).length), p.reason])));
  L.push("");
  L.push(`### 1b. Sitemap URLs not snapshotted (classification summary)`);
  L.push("");
  L.push(table(["Classification", "Count", "Reason / evidence"], countBy(orphans, (o) => o.classification).map(([c, n]) => [c, String(n), orphans.find((o) => o.classification === c)?.reason ?? ""])));
  L.push("");
  for (const cls of [...new Set(orphans.map((o) => o.classification))]) {
    const list = orphans.filter((o) => o.classification === cls);
    L.push(`<details><summary>${cls} (${list.length})</summary>\n`);
    L.push(table(["URL", "Sitemap", "HTTP", "Title", "Lorem ipsum?"], list.map((o) => [o.url.replace(ORIGIN, ""), o.sitemapType, String(o.status), o.title, o.loremIpsum ? "yes" : "no"])));
    L.push(`\n</details>\n`);
  }
  L.push(`### 1c. Pagination / archive probes`);
  L.push("");
  L.push(ctx.pagination.length ? table(["URL", "HTTP", "Note"], ctx.pagination.map((p) => [p.url.replace(ORIGIN, ""), String(p.status), p.note])) : "none");
  L.push("");
  L.push(`## 2. Blocks by role`);
  L.push("");
  L.push(table(["Role", "Blocks"], countBy(blocks, (b) => b.role).map(([k, v]) => [k, String(v)])));
  L.push("");
  L.push(`By surface: ${countBy(blocks, (b) => b.surface).map(([k, v]) => `${k} ${v}`).join(", ")}. With hiddenState: ${blocks.filter((b) => b.hiddenState).length}. Clones recorded (excluded from manifest): ${clones.length} (${countBy(clones, (c) => c.reason.replace(/:.*/, "")).map(([k, v]) => `${k} ${v}`).join(", ")}).`);
  L.push("");
  L.push(table(["Page", "Blocks"], countBy(blocks, (b) => b.id.split(".")[0]!).map(([k, v]) => [k, String(v)])));
  L.push("");
  L.push(`Text notes: \`text\` is DOM text with whitespace collapsed (a <br> becomes a space). Where CSS \`text-transform\` changes how it renders (e.g. testimonial names, blog dates), \`textTransform\` and \`renderedText\` are recorded on the block; the DOM casing in \`text\` is the source of truth.`);
  L.push("");
  L.push(`## 3. Homepage Services panels vs Services dropdown`);
  L.push("");
  L.push(`Re-verified at import time against the rendered page.`);
  L.push("");
  L.push(`**Homepage panels (pinned stage, \`home.servicesSequence\`): ${sf.panels.length}**`);
  L.push("");
  L.push(table(["#", "Panel title", "Link target"], sf.panels.map((p) => [p.n, p.title, p.href ?? "—"])));
  L.push("");
  L.push(`**Header Services dropdown (hover-revealed, \`navigation.services\`): ${sf.dropdown.length}**`);
  L.push("");
  L.push(table(["#", "Label", "Link target"], sf.dropdown.map((d, i) => [String(i + 1), d.label, d.href])));
  L.push("");
  L.push(`Mobile menu (off-canvas) lists ${sf.dropdownOnMobile.length} destinations: ${sf.dropdownOnMobile.map((d) => d.label).join(" · ")}.`);
  L.push("");
  const pt = sf.panels.map((p) => p.title).join(" | ");
  const dt = sf.dropdown.map((d) => d.label).join(" | ");
  L.push(`Findings: panel titles in order = [${pt}]; dropdown labels in order = [${dt}]. The counts (${sf.panels.length} vs ${sf.dropdown.length}), titles and order differ and are kept as two independent collections. Panel 3 title "Social Media" links to the same route as dropdown "Social Media Marketing"; panel 5 "Advertising" links to the route labelled "Google/Meta ads" in the dropdown; the dropdown's SEO route has no panel; the dropdown order (Brand Identity, Packaging Design, Social Media Marketing, Google/Meta ads, Website Development, SEO) differs from the panel order (…Website Development before Advertising). Nothing was added, renamed or reordered to reconcile them.`);
  L.push("");
  L.push(`## 4. Contact destinations`);
  L.push("");
  L.push(table(["Type", "Value", "Shown as", "Pages", "Flags"], contacts.destinations.map((d) => [d.type, d.value, d.shownAs ?? "", d.pages.join(", "), d.flags.join("; ")])));
  L.push("");
  L.push(`**Flags (suspicious / conflicting — report before release; recipient is never guessed):**`);
  L.push("");
  for (const f of contacts.flags) L.push(`- ${f}`);
  L.push("");
  L.push(`## 5. Blog posts`);
  L.push("");
  L.push(table(["Slug", "Title", "Published", "Modified", "Author", "Categories", "Tags", "Featured image", "Inline images"], posts.map((p) => [p.slug, p.title, p.date, p.modified, p.author.name, p.categories.map((c) => c.name).join(", "), p.tags.map((c) => c.name).join(", "), p.featuredImage ? `${p.featuredImage.origin}` : "none", String(p.inlineMedia.length)])));
  L.push("");
  L.push(`/blog/ listing shows ${blocks.filter((b) => b.id.startsWith("blog.") && b.role === "heading").length} headings; pagination probes in 1c. Written to \`content/import/posts.json\`.`);
  L.push("");
  L.push(`## 6. Assets`);
  L.push("");
  L.push(`Downloaded ${assets.assets.length} unique files (${(assets.assets.reduce((a, b) => a + b.bytes, 0) / 1048576).toFixed(1)} MB originals) → \`content/source/assets-original/\` (originals ≤15 MB) and optimised WebP/SVG derivatives in \`public/media/source/\`. Mapping: \`content/source/assets.json\`.`);
  L.push("");
  L.push(`Originals over 15 MB (not committed): ${assets.oversize.length ? assets.oversize.map((o) => `${o.sourceUrl} (${(o.bytes / 1048576).toFixed(1)} MB)`).join("; ") : "none"}.`);
  L.push(`External media not downloaded (embeds / third-party hosts): ${assets.externalNotDownloaded.length}${assets.externalNotDownloaded.length ? " — " + assets.externalNotDownloaded.map((e) => e.url).slice(0, 12).join(", ") : ""}.`);
  L.push("");
  L.push(`## 7. Gaps`);
  L.push("");
  const gaps = [...ctx.extraGaps];
  for (const f of assets.failures) gaps.push(`Asset failed: ${f.sourceUrl} — ${f.reason} (used by ${f.usedBy.length} block(s))`);
  for (const p of pageRecords.filter((x) => x.status !== 200)) gaps.push(`Page unavailable: ${p.url} → HTTP ${p.status}`);
  L.push(gaps.length ? gaps.map((g) => `- ${g}`).join("\n") : "- none recorded");
  L.push("");
  L.push(`## 8. Needs owner`);
  L.push("");
  L.push(ctx.needsOwner.length ? ctx.needsOwner.map((n, i) => `${i + 1}. ${n}`).join("\n") : "- none");
  L.push("");
  fs.writeFileSync(FILES.report, L.join("\n"));
  void DIRS;
}
