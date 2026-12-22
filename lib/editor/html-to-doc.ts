/**
 * Convert sanitised WordPress body HTML into the editor doc. Server-side (node-html-parser).
 * Images are resolved through `resolveImage`, which uploads/links them and returns a media id.
 */
import { parse, HTMLElement, Node as HNode, NodeType } from "node-html-parser";
import type { Doc, DocNode, Mark } from "./schema";

/** Alt text must be plain text ≤600 chars; anything that looks like a URL (or data:/blob:) is dropped. */
export function cleanAlt(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  if (/^(blob:|data:|https?:|\/\/|www\.)/i.test(t)) return "";
  return t.length > 600 ? t.slice(0, 600).trimEnd() : t;
}

export interface ImageRef { src: string; alt: string; width?: number; height?: number }
export type ResolveImage = (img: ImageRef) => Promise<string | null>;

type Ctx = { resolveImage: ResolveImage };

const WS = /[\s\u00a0]+/g;

function normalizeText(s: string): string {
  return s.replace(/\r?\n+/g, " ").replace(/[ \t]{2,}/g, " ");
}

function markFor(el: HTMLElement): Mark | null {
  switch (el.tagName?.toLowerCase()) {
    case "b": case "strong": return { type: "bold" };
    case "i": case "em": return { type: "italic" };
    case "u": return { type: "underline" };
    case "s": case "strike": case "del": return { type: "strike" };
    case "a": {
      const href = el.getAttribute("href")?.trim();
      if (!href || !/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(href)) return null;
      const target = el.getAttribute("target") === "_blank" ? "_blank" : null;
      return { type: "link", attrs: { href, target, rel: target ? "noopener noreferrer" : null } };
    }
    default: return null;
  }
}

/** Inline content of an element, with marks inherited. */
function inlineNodes(parent: HNode, marks: Mark[]): DocNode[] {
  const out: DocNode[] = [];
  for (const child of parent.childNodes) {
    if (child.nodeType === NodeType.TEXT_NODE) {
      const text = normalizeText(child.rawText.replace(/&nbsp;/g, "\u00a0"));
      const decoded = decode(text);
      if (decoded.length) out.push(marks.length ? { type: "text", text: decoded, marks } : { type: "text", text: decoded });
    } else if (child.nodeType === NodeType.ELEMENT_NODE) {
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (tag === "br") out.push({ type: "hardBreak" });
      else {
        const m = markFor(el);
        out.push(...inlineNodes(el, m ? [...marks.filter((x) => x.type !== m.type), m] : marks));
      }
    }
  }
  return out;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—" };
export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

/** Trim leading/trailing whitespace of an inline run and collapse edge-space text nodes. */
function tidyInline(nodes: DocNode[]): DocNode[] {
  const res = nodes.map((n) => ({ ...n }));
  while (res.length && res[0]!.type === "hardBreak") res.shift();
  while (res.length && res[res.length - 1]!.type === "hardBreak") res.pop();
  const first = res[0];
  if (first?.type === "text") first.text = first.text!.replace(/^[ \t]+/, "");
  const last = res[res.length - 1];
  if (last?.type === "text") last.text = last.text!.replace(/[ \t]+$/, "");
  const cleaned = res.filter((n) => n.type !== "text" || n.text!.length > 0);
  // merge adjacent text nodes with identical marks
  const merged: DocNode[] = [];
  for (const n of cleaned) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === "text" && n.type === "text" && JSON.stringify(prev.marks ?? []) === JSON.stringify(n.marks ?? [])) {
      prev.text += n.text!;
    } else merged.push(n);
  }
  return merged;
}

const isBlank = (n: DocNode[]) => n.every((x) => x.type === "text" && !x.text!.replace(WS, ""));

async function blockFromElement(el: HTMLElement, ctx: Ctx): Promise<DocNode[]> {
  const tag = el.tagName.toLowerCase();
  switch (tag) {
    case "p": {
      // an <img> inside a <p> becomes its own block; text around it stays paragraphs
      const imgs = el.querySelectorAll("img");
      if (imgs.length) return splitMixed(el, ctx);
      const content = tidyInline(inlineNodes(el, []));
      return isBlank(content) ? [] : [{ type: "paragraph", content }];
    }
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
      const level = Math.min(Number(tag[1]), 4); // schema covers 1–4; h5/h6 → 4
      const content = tidyInline(inlineNodes(el, []));
      return isBlank(content) ? [] : [{ type: "heading", attrs: { level }, content }];
    }
    case "ul": case "ol": {
      const items: DocNode[] = [];
      for (const li of el.childNodes) {
        if (li.nodeType !== NodeType.ELEMENT_NODE || (li as HTMLElement).tagName.toLowerCase() !== "li") continue;
        const kids = await blocksOf(li as HTMLElement, ctx);
        if (kids.length) items.push({ type: "listItem", content: kids });
      }
      if (!items.length) return [];
      return [tag === "ul" ? { type: "bulletList", content: items } : { type: "orderedList", attrs: { start: Number(el.getAttribute("start") ?? 1) || 1 }, content: items }];
    }
    case "blockquote": {
      const kids = await blocksOf(el, ctx);
      return kids.length ? [{ type: "blockquote", content: kids }] : [];
    }
    case "hr": return [{ type: "horizontalRule" }];
    case "img": return imageBlock(el, ctx);
    case "table": {
      const rows: DocNode[] = [];
      for (const tr of el.querySelectorAll("tr")) {
        const cells: DocNode[] = [];
        for (const c of tr.childNodes) {
          if (c.nodeType !== NodeType.ELEMENT_NODE) continue;
          const ce = c as HTMLElement;
          const ct = ce.tagName.toLowerCase();
          if (ct !== "td" && ct !== "th") continue;
          const kids = await blocksOf(ce, ctx);
          cells.push({ type: ct === "th" ? "tableHeader" : "tableCell", content: kids.length ? kids : [{ type: "paragraph" }] });
        }
        if (cells.length) rows.push({ type: "tableRow", content: cells });
      }
      return rows.length ? [{ type: "table", content: rows }] : [];
    }
    case "br": return [];
    default:
      // div/section/figure/etc: descend
      return blocksOf(el, ctx);
  }
}

async function imageBlock(el: HTMLElement, ctx: Ctx): Promise<DocNode[]> {
  const src = el.getAttribute("src");
  if (!src) return [];
  const w = Number(el.getAttribute("width")) || undefined;
  const h = Number(el.getAttribute("height")) || undefined;
  const alt = cleanAlt(decode(el.getAttribute("alt") ?? ""));
  const mediaId = await ctx.resolveImage({ src, alt, width: w, height: h });
  if (!mediaId) return [];
  return [{ type: "image", attrs: { mediaId, alt, caption: null, width: null, widthUnit: "%", height: null, align: "center", wrap: false, layout: "block", fit: "cover", aspectLocked: true } }];
}

async function splitMixed(el: HTMLElement, ctx: Ctx): Promise<DocNode[]> {
  const out: DocNode[] = [];
  let run: HNode[] = [];
  const flush = () => {
    if (!run.length) return;
    const holder = parse("<p></p>").firstChild as HTMLElement;
    run.forEach((n) => holder.appendChild(n));
    const content = tidyInline(inlineNodes(holder, []));
    if (!isBlank(content)) out.push({ type: "paragraph", content });
    run = [];
  };
  for (const child of [...el.childNodes]) {
    if (child.nodeType === NodeType.ELEMENT_NODE && (child as HTMLElement).tagName.toLowerCase() === "img") {
      flush();
      out.push(...(await imageBlock(child as HTMLElement, ctx)));
    } else run.push(child);
  }
  flush();
  return out;
}

/** Children of a container as blocks; stray inline runs become paragraphs. */
async function blocksOf(parent: HTMLElement, ctx: Ctx): Promise<DocNode[]> {
  const out: DocNode[] = [];
  let run: HNode[] = [];
  const flush = () => {
    if (!run.length) return;
    const holder = parse("<p></p>").firstChild as HTMLElement;
    run.forEach((n) => holder.appendChild(n));
    const content = tidyInline(inlineNodes(holder, []));
    if (!isBlank(content)) out.push({ type: "paragraph", content });
    run = [];
  };
  const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "blockquote", "hr", "img", "table", "div", "section", "figure", "li"]);
  for (const child of [...parent.childNodes]) {
    if (child.nodeType === NodeType.ELEMENT_NODE && BLOCK.has((child as HTMLElement).tagName.toLowerCase())) {
      flush();
      out.push(...(await blockFromElement(child as HTMLElement, ctx)));
    } else if (child.nodeType === NodeType.TEXT_NODE || child.nodeType === NodeType.ELEMENT_NODE) run.push(child);
  }
  flush();
  return out;
}

export async function htmlToDoc(html: string, resolveImage: ResolveImage): Promise<Doc> {
  const root = parse(html, { blockTextElements: { script: false, style: false, noscript: false } });
  const content = await blocksOf(root as unknown as HTMLElement, { resolveImage });
  return { type: "doc", content };
}
