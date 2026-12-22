import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FILES, ORIGIN } from "./config";
import type { PageCaptures } from "./manifest";
import type { ManifestBlock } from "./types";
import { normText, politeFetch, writeJson } from "./util";

interface WpPost {
  id: number;
  slug: string;
  link: string;
  date: string;
  modified: string;
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
  featured_media: number;
  categories: number[];
  tags: number[];
  author: number;
  yoast_head_json?: Record<string, unknown> & { og_image?: Array<{ url: string; width: number; height: number }>; author?: string };
  _embedded?: {
    author?: Array<{ name: string; slug: string; link: string }>;
    "wp:featuredmedia"?: Array<{ source_url: string; alt_text: string; media_details?: { width: number; height: number } }>;
    "wp:term"?: Array<Array<{ name: string; slug: string; taxonomy: string; link: string }>>;
  };
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&hellip;/g, "…")
    .replace(/&#8217;/g, "’")
    .replace(/&#8216;/g, "‘")
    .replace(/&#8220;/g, "“")
    .replace(/&#8221;/g, "”")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&#038;/g, "&");

const SANITIZER = `(function(html){
  var ALLOWED = {H1:1,H2:1,H3:1,H4:1,H5:1,H6:1,P:1,UL:1,OL:1,LI:1,A:1,STRONG:1,B:1,EM:1,I:1,U:1,S:1,SUP:1,SUB:1,BR:1,HR:1,BLOCKQUOTE:1,PRE:1,CODE:1,IMG:1,FIGURE:1,FIGCAPTION:1,TABLE:1,THEAD:1,TBODY:1,TFOOT:1,TR:1,TH:1,TD:1,CAPTION:1};
  var DROP = {SCRIPT:1,STYLE:1,NOSCRIPT:1,TEMPLATE:1,IFRAME:1,FORM:1,INPUT:1,BUTTON:1,SELECT:1,TEXTAREA:1,SVG:1,CANVAS:1,OBJECT:1,EMBED:1};
  var INLINE = {A:1,STRONG:1,B:1,EM:1,I:1,U:1,S:1,SUP:1,SUB:1,BR:1,CODE:1,IMG:0,SPAN:1};
  var src = new DOMParser().parseFromString('<body>'+html+'</body>','text/html').body;
  var out = document.implementation.createHTMLDocument('').body;
  function bestImg(im){
    var ss = im.getAttribute('srcset')||im.getAttribute('data-srcset'); var best=null;
    if(ss) ss.split(',').forEach(function(p){var m=p.trim().split(/\\s+/); var w=parseFloat(m[1]||'0'); if(m[0]&&!/^data:/.test(m[0])&&(!best||w>best.w)) best={u:m[0],w:w};});
    return best? best.u : (im.getAttribute('data-src')||im.getAttribute('src'));
  }
  function walk(node, parent){
    for (var c=node.firstChild;c;c=c.nextSibling){
      if(c.nodeType===3){ parent.appendChild(out.ownerDocument.createTextNode(c.data)); continue; }
      if(c.nodeType!==1) continue;
      var t=c.tagName;
      if(DROP[t]) continue;
      if(!ALLOWED[t]){ walk(c,parent); continue; }
      var e=out.ownerDocument.createElement(t.toLowerCase());
      if(t==='A'){ var h=c.getAttribute('href'); if(h) e.setAttribute('href',h); if(c.getAttribute('title')) e.setAttribute('title',c.getAttribute('title')); }
      else if(t==='IMG'){ var s=bestImg(c); if(!s) continue; e.setAttribute('src',s); e.setAttribute('alt',c.getAttribute('alt')||''); if(c.getAttribute('width')) e.setAttribute('width',c.getAttribute('width')); if(c.getAttribute('height')) e.setAttribute('height',c.getAttribute('height')); }
      else if(t==='TD'||t==='TH'){ if(c.getAttribute('colspan')) e.setAttribute('colspan',c.getAttribute('colspan')); if(c.getAttribute('rowspan')) e.setAttribute('rowspan',c.getAttribute('rowspan')); }
      walk(c,e);
      parent.appendChild(e);
    }
  }
  walk(src,out);
  // wrap loose inline runs at the top level into paragraphs
  var final = out.ownerDocument.createElement('div'); var run=null;
  function flush(){ if(run){ if(run.textContent.replace(/\\s+/g,'')||run.querySelector('img')) final.appendChild(run); run=null; } }
  Array.prototype.slice.call(out.childNodes).forEach(function(n){
    var inl = n.nodeType===3 || (n.nodeType===1 && (INLINE[n.tagName]===1));
    if(inl){ if(!run) run=out.ownerDocument.createElement('p'); run.appendChild(n); }
    else { flush(); final.appendChild(n); }
  });
  flush();
  // drop empty elements (except media / br / hr)
  (function prune(el){ Array.prototype.slice.call(el.children).forEach(function(ch){ prune(ch); var t=ch.tagName; if(t==='IMG'||t==='BR'||t==='HR'||t==='TD'||t==='TH'||t==='TR') return; if(!ch.textContent.replace(/\\s+/g,'') && !ch.querySelector('img')) ch.remove(); }); })(final);
  return final.innerHTML.replace(/>\\s+</g,'><').replace(/\\s{2,}/g,' ').trim();
})`;

export interface PostRecord {
  wpId: number;
  title: string;
  slug: string;
  originalUrl: string;
  path: string;
  date: string;
  modified: string;
  author: { name: string; slug: string | null };
  categories: Array<{ name: string; slug: string; url: string }>;
  tags: Array<{ name: string; slug: string; url: string }>;
  excerpt: string;
  excerptSource: string;
  excerptFull: string;
  bodyHtml: string;
  featuredImage: { src: string; alt: string | null; width?: number; height?: number; origin: string } | null;
  inlineMedia: Array<{ src: string; alt: string; width?: number; height?: number }>;
  seo: { title: string | null; description: string | null; canonical: string | null; robots: unknown; og: Record<string, unknown>; twitter: Record<string, unknown> };
  manifestBlockIds: { title: string | null; excerpt: string | null };
}

export async function importPosts(pages: PageCaptures[], blocks: ManifestBlock[]): Promise<PostRecord[]> {
  const res = await politeFetch(`${ORIGIN}/wp-json/wp/v2/posts?_embed=1&per_page=100&status=publish`);
  if (!res.ok) throw new Error(`posts REST ${res.status}`);
  const posts = (await res.json()) as WpPost[];
  const browser = await chromium.launch();
  const pg = await (await browser.newContext()).newPage();
  await pg.addInitScript({ content: "window.__name = window.__name || function (f) { return f; };" });
  await pg.goto("about:blank");
  const out: PostRecord[] = [];
  const blogListing = pages.find((p) => p.slug === "blog");
  for (const p of posts) {
    const bodyHtml = await pg.evaluate(`${SANITIZER}(${JSON.stringify(p.content.rendered)})`) as string;
    const inline = await pg.evaluate(`(function(html){var d=new DOMParser().parseFromString(html,'text/html');return Array.prototype.map.call(d.querySelectorAll('img'),function(i){return {src:i.getAttribute('src'),alt:i.getAttribute('alt')||'',width:parseInt(i.getAttribute('width')||'0',10)||undefined,height:parseInt(i.getAttribute('height')||'0',10)||undefined};});})(${JSON.stringify(bodyHtml)})`) as PostRecord["inlineMedia"];
    const terms = (p._embedded?.["wp:term"] ?? []).flat();
    const yo = p.yoast_head_json ?? {};
    const fm = p._embedded?.["wp:featuredmedia"]?.[0];
    const og0 = (yo.og_image as Array<{ url: string; width: number; height: number }> | undefined)?.[0];
    const title = normText(decode(p.title.rendered));
    // excerpt as rendered on the blog listing (theme truncates it): find the listing block for this post
    const slugPath = new URL(p.link).pathname;
    let excerptBlock: ManifestBlock | undefined;
    if (blogListing) {
      const listing = blocks.filter((b) => b.id.startsWith("blog.") && b.role !== "meta" && b.sourceUrl === blogListing.url);
      const idx = listing.findIndex((b) => b.href && new URL(b.href, ORIGIN).pathname === slugPath && normText(b.text).toLowerCase() === title.toLowerCase());
      excerptBlock = idx >= 0 ? listing.slice(idx + 1).find((b) => b.role === "excerpt" || (b.role === "paragraph" && b.text.length > 40)) : undefined;
    }
    const titleBlock = blocks.find((b) => b.id.startsWith("blog.") && normText(b.text).toLowerCase() === title.toLowerCase() && b.href && new URL(b.href, ORIGIN).pathname === slugPath);
    out.push({
      wpId: p.id,
      title,
      slug: p.slug,
      originalUrl: p.link,
      path: slugPath,
      date: p.date,
      modified: p.modified,
      author: { name: p._embedded?.author?.[0]?.name ?? String(yo.author ?? ""), slug: p._embedded?.author?.[0]?.slug ?? null },
      categories: terms.filter((t) => t.taxonomy === "category").map((t) => ({ name: t.name, slug: t.slug, url: t.link })),
      tags: terms.filter((t) => t.taxonomy === "post_tag").map((t) => ({ name: t.name, slug: t.slug, url: t.link })),
      excerpt: excerptBlock ? excerptBlock.text : "",
      excerptSource: excerptBlock ? `manifest block ${excerptBlock.id} (blog listing, as rendered)` : "listing block not found",
      excerptFull: normText(decode(p.excerpt.rendered)),
      bodyHtml,
      featuredImage: fm
        ? { src: fm.source_url, alt: fm.alt_text || null, width: fm.media_details?.width, height: fm.media_details?.height, origin: "wp:featuredmedia" }
        : og0
          ? { src: og0.url, alt: null, width: og0.width, height: og0.height, origin: "yoast og:image (featured media not exposed by REST)" }
          : null,
      inlineMedia: inline,
      seo: {
        title: (yo.title as string) ?? null,
        description: (yo.description as string) ?? (yo.og_description as string) ?? null,
        canonical: (yo.canonical as string) ?? null,
        robots: yo.robots ?? null,
        og: Object.fromEntries(Object.entries(yo).filter(([k]) => k.startsWith("og_") || k.startsWith("article_"))),
        twitter: Object.fromEntries(Object.entries(yo).filter(([k]) => k.startsWith("twitter_"))),
      },
      manifestBlockIds: { title: titleBlock?.id ?? null, excerpt: excerptBlock?.id ?? null },
    });
  }
  await browser.close();
  out.sort((a, b) => b.date.localeCompare(a.date));
  fs.mkdirSync(path.dirname(FILES.posts), { recursive: true });
  writeJson(FILES.posts, { generated: new Date().toISOString(), source: `${ORIGIN}/wp-json/wp/v2/posts (read-only) cross-checked with rendered pages`, posts: out });
  return out;
}
