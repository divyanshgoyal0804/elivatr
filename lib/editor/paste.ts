/**
 * Paste cleaning for Word / Google Docs / web HTML. Pure string → string (works in the browser and in unit tests).
 * Rebuilds the clipboard HTML from an allow-list: only structural tags and a handful of normalised inline styles
 * survive, so nothing pasted is ever executed or carried into the document verbatim.
 */
import { parse, type HTMLElement, type Node as HNode } from "node-html-parser";
import { INDENT_MAX, fontCss, fontKeyFromCss, isSafeHref, nearestFontSize } from "./config";

const DROP = new Set(["script", "style", "iframe", "object", "embed", "head", "title", "meta", "link", "svg", "math", "video", "audio", "canvas", "form", "input", "button", "select", "textarea", "noscript", "template", "img", "picture", "source", "frame", "frameset", "applet", "base", "xml", "o:p", "w:sdt"]);
const CONTAINERS = new Set(["div", "section", "article", "main", "header", "footer", "aside", "nav", "figure", "figcaption", "center", "html", "body", "address", "details", "summary", "fieldset", "dl", "dd", "dt"]);
const BLOCKISH = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "hr", "pre", ...CONTAINERS]);

const NAMED_COLORS: Record<string, string> = { red: "#ff0000", blue: "#0000ff", green: "#008000", orange: "#ffa500", purple: "#800080", gray: "#808080", grey: "#808080", yellow: "#ffff00", navy: "#000080", maroon: "#800000", teal: "#008080", olive: "#808000", lime: "#00ff00", aqua: "#00ffff", fuchsia: "#ff00ff", silver: "#c0c0c0" };
const NO_COLOR = new Set(["", "black", "windowtext", "inherit", "initial", "unset", "auto", "currentcolor", "transparent", "none", "#000", "#000000", "rgb(0,0,0)", "rgba(0,0,0,1)"]);
const NO_BG = new Set(["", "white", "#fff", "#ffffff", "transparent", "none", "window", "inherit", "initial", "unset", "auto", "rgba(0,0,0,0)", "rgb(255,255,255)"]);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attrEsc = (s: string) => esc(s).replace(/"/g, "&quot;");

export function parseStyle(style: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of (style ?? "").split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim().replace(/\s*!important\s*$/i, "");
  }
  return out;
}

function toPx(v: string): { px: number; pt: boolean } | null {
  const m = /^(\d*\.?\d+)\s*(pt|px|em|rem|in|cm)$/i.exec(v.trim());
  if (!m) return null;
  const n = parseFloat(m[1]!);
  const u = m[2]!.toLowerCase();
  if (u === "pt") return { px: (n * 4) / 3, pt: true };
  if (u === "px") return { px: n, pt: false };
  if (u === "in") return { px: n * 96, pt: false };
  if (u === "cm") return { px: n * 37.8, pt: false };
  return { px: n * 16, pt: false };
}

function normColor(v: string | undefined, noSet: Set<string>): string | null {
  if (!v) return null;
  const t = v.trim().toLowerCase().replace(/\s+/g, "");
  if (noSet.has(t)) return null;
  if (NAMED_COLORS[t]) return NAMED_COLORS[t]!;
  if (/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/.test(t)) return t;
  const m = /^rgba?\((\d{1,3}),(\d{1,3}),(\d{1,3})(?:,([\d.]+))?\)$/.exec(t);
  if (m) return m[4] !== undefined && parseFloat(m[4]) === 0 ? null : `rgb(${m[1]}, ${m[2]}, ${m[3]})`;
  return null;
}

interface Fmt { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; size?: number; family?: string; color?: string; bg?: string }

function formats(el: HTMLElement, opts: { heading: boolean }): Fmt {
  const tag = el.tagName.toLowerCase();
  const st = parseStyle(el.getAttribute("style"));
  const f: Fmt = {};
  const w = (st["font-weight"] ?? "").toLowerCase();
  const weightBold = w === "bold" || w === "bolder" || (/^\d+$/.test(w) && parseInt(w, 10) >= 600);
  const weightNormal = w === "normal" || (/^\d+$/.test(w) && parseInt(w, 10) < 600);
  if (!opts.heading && (((tag === "b" || tag === "strong") && !weightNormal) || weightBold)) f.bold = true;
  if (tag === "i" || tag === "em" || /italic|oblique/i.test(st["font-style"] ?? "")) f.italic = true;
  const deco = `${st["text-decoration"] ?? ""} ${st["text-decoration-line"] ?? ""}`;
  if (tag !== "a" && (tag === "u" || /underline/i.test(deco))) f.underline = true;
  if (tag === "s" || tag === "strike" || tag === "del" || /line-through/i.test(deco)) f.strike = true;
  if (!opts.heading) {
    const sz = st["font-size"] ? toPx(st["font-size"]) : null;
    // Word / Docs write their default body size (10.5–12pt) on every run; treat that as "no explicit size".
    if (sz && !(sz.pt && sz.px >= 14 && sz.px <= 16.01)) f.size = nearestFontSize(sz.px);
    const fam = st["font-family"] ? fontKeyFromCss(st["font-family"]) : null;
    if (fam) f.family = fam;
    const color = normColor(st["color"], NO_COLOR);
    if (color) f.color = color;
  }
  const bg = normColor(st["background-color"] ?? st["background"], NO_BG);
  if (bg) f.bg = bg;
  return f;
}

function wrap(inner: string, f: Fmt): string {
  if (!inner) return inner;
  let out = inner;
  const style: string[] = [];
  if (f.family) style.push(`font-family: ${fontCss(f.family)}`);
  if (f.size) style.push(`font-size: ${f.size}px`);
  if (f.color) style.push(`color: ${f.color}`);
  if (style.length) out = `<span style="${attrEsc(style.join("; "))}">${out}</span>`;
  if (f.bg) out = `<mark data-color="${attrEsc(f.bg)}" style="background-color: ${attrEsc(f.bg)}">${out}</mark>`;
  if (f.strike) out = `<s>${out}</s>`;
  if (f.underline) out = `<u>${out}</u>`;
  if (f.italic) out = `<em>${out}</em>`;
  if (f.bold) out = `<strong>${out}</strong>`;
  return out;
}

interface Ctx { heading: boolean; pre: boolean }

const isEl = (n: HNode): n is HTMLElement => n.nodeType === 1;
const isText = (n: HNode) => n.nodeType === 3;
const tagOf = (n: HTMLElement) => n.tagName.toLowerCase();

function blockAttrs(el: HTMLElement, allowIndent: boolean): string {
  const st = parseStyle(el.getAttribute("style"));
  let out = "";
  const align = (st["text-align"] ?? "").toLowerCase();
  if (["center", "right", "justify"].includes(align)) out += ` style="text-align: ${align}"`;
  else if (el.getAttribute("align") && ["center", "right", "justify"].includes(el.getAttribute("align")!.toLowerCase())) out += ` style="text-align: ${el.getAttribute("align")!.toLowerCase()}"`;
  if (allowIndent) {
    const ml = st["margin-left"] ?? st["padding-left"];
    const px = ml ? toPx(ml)?.px : undefined;
    const level = px ? Math.min(INDENT_MAX, Math.round(px / 48)) : 0;
    if (level > 0) out += ` data-indent="${level}"`;
  }
  return out;
}

function isMsoListPara(n: HNode): n is HTMLElement {
  if (!isEl(n) || tagOf(n) !== "p") return false;
  const m = /mso-list:\s*([^;]+)/i.exec(n.getAttribute("style") ?? "");
  return !!m && !/^none\b/i.test(m[1]!.trim());
}

function inlineChildren(parent: HTMLElement, ctx: Ctx): string {
  return parent.childNodes.map((c) => inlineNode(c, ctx)).join("");
}

function inlineNode(n: HNode, ctx: Ctx): string {
  if (isText(n)) {
    const t = n.text;
    return esc(ctx.pre ? t.replace(/\r/g, "") : t.replace(/[ \t\r\n\f]+/g, " "));
  }
  if (!isEl(n)) return "";
  const tag = tagOf(n);
  if (DROP.has(tag)) return "";
  if (/mso-list:\s*ignore/i.test(n.getAttribute("style") ?? "")) return "";
  if (tag === "br") return /Apple-interchange-newline/.test(n.getAttribute("class") ?? "") ? "" : "<br>";
  if (tag === "a") {
    const href = (n.getAttribute("href") ?? "").trim();
    const inner = wrap(inlineChildren(n, ctx), formats(n, { heading: ctx.heading }));
    return href && isSafeHref(href) && inner ? `<a href="${attrEsc(href)}">${inner}</a>` : inner;
  }
  if (BLOCKISH.has(tag)) return inlineChildren(n, ctx); // block inside inline context: flatten
  return wrap(inlineChildren(n, ctx), formats(n, { heading: ctx.heading }));
}

const hasBlockChild = (el: HTMLElement) => el.childNodes.some((c) => isEl(c) && !DROP.has(tagOf(c)) && BLOCKISH.has(tagOf(c)));

/** Children of a block container: runs of inline content become <p>, block children are converted recursively. */
function blocks(children: HNode[], ctx: Ctx): string {
  let out = "";
  let inline = "";
  const flush = () => {
    if (inline.replace(/<br>|\s|&nbsp;/g, "")) out += `<p>${inline.trim()}</p>`;
    inline = "";
  };
  for (let i = 0; i < children.length; i++) {
    const c = children[i]!;
    if (isEl(c) && !DROP.has(tagOf(c)) && !BLOCKISH.has(tagOf(c)) && hasBlockChild(c)) {
      // inline wrapper around blocks (Google Docs' <b id="docs-internal-guid-…">): unwrap
      flush();
      out += blocks(c.childNodes, ctx);
    } else if (isEl(c) && !DROP.has(tagOf(c)) && BLOCKISH.has(tagOf(c))) {
      flush();
      if (isMsoListPara(c)) {
        const run: HTMLElement[] = [];
        while (i < children.length && (isMsoListPara(children[i]!) || (isText(children[i]!) && !children[i]!.text.trim()))) {
          if (isMsoListPara(children[i]!)) run.push(children[i] as HTMLElement);
          i++;
        }
        i--;
        out += msoLists(run, ctx);
      } else out += blockNode(c, ctx);
    } else inline += inlineNode(c, ctx);
  }
  flush();
  return out;
}

function msoLists(paras: HTMLElement[], ctx: Ctx): string {
  const items = paras.map((p) => {
    const style = p.getAttribute("style") ?? "";
    const level = parseInt(/level(\d+)/i.exec(style)?.[1] ?? "1", 10);
    const marker = p.querySelector("[style*='mso-list:Ignore'], [style*='mso-list: Ignore'], [style*='mso-list:ignore']")?.text.replace(/[\s\u00a0]/g, "") ?? "";
    const ordered = /^(\d+|[a-zA-Z]{1,3}|[ivxlcdmIVXLCDM]+)[.)]$/.test(marker);
    const id = /mso-list:\s*(l\d+)/i.exec(style)?.[1] ?? "l0";
    return { level, id, type: ordered ? "ol" : "ul", html: inlineChildren(p, ctx).trim() || "" };
  });
  const base = Math.min(...items.map((i) => i.level));
  const build = (start: number, level: number): [string, number] => {
    const type = items[start]!.type;
    let out = `<${type}>`;
    let i = start;
    while (i < items.length && items[i]!.level >= level && (items[i]!.level > level || items[i]!.id === items[start]!.id)) {
      if (items[i]!.level === level) {
        out += `<li><p>${items[i]!.html}</p>`;
        i++;
        if (i < items.length && items[i]!.level > level) {
          const [h, n] = build(i, items[i]!.level);
          out += h;
          i = n;
        }
        out += "</li>";
      } else {
        const [h, n] = build(i, items[i]!.level);
        out += `<li>${h}</li>`;
        i = n;
      }
    }
    return [`${out}</${type}>`, i];
  };
  let html = "";
  let i = 0;
  while (i < items.length) {
    const [h, n] = build(i, base);
    html += h;
    i = n;
  }
  return html;
}

function blockNode(el: HTMLElement, ctx: Ctx): string {
  const tag = tagOf(el);
  if (DROP.has(tag)) return "";
  const f = formats(el, { heading: ctx.heading });
  const inlineFmt: Fmt = { ...f };
  switch (tag) {
    case "p": {
      const html = wrap(inlineChildren(el, ctx), inlineFmt).trim();
      return `<p${blockAttrs(el, true)}>${html}</p>`;
    }
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
      const level = Math.min(parseInt(tag[1]!, 10), 4);
      const html = inlineChildren(el, { ...ctx, heading: true }).trim();
      return `<h${level}${blockAttrs(el, false)}>${wrap(html, { underline: f.underline, strike: f.strike, italic: f.italic, bg: f.bg })}</h${level}>`;
    }
    case "ul": case "ol": {
      const items = el.childNodes.filter((c): c is HTMLElement => isEl(c) && tagOf(c) === "li").map((li) => blockNode(li, ctx)).join("");
      return items ? `<${tag}>${items}</${tag}>` : "";
    }
    case "li": {
      const inner = hasBlockChild(el) ? blocks(el.childNodes, ctx) : `<p>${inlineChildren(el, ctx).trim()}</p>`;
      return `<li>${inner}</li>`;
    }
    case "blockquote": return `<blockquote>${blocks(el.childNodes, ctx) || "<p></p>"}</blockquote>`;
    case "hr": return "<hr>";
    case "pre": return `<p>${inlineChildren(el, { ...ctx, pre: true }).replace(/\n/g, "<br>")}</p>`;
    case "table": case "thead": case "tbody": case "tfoot": {
      if (tag !== "table") return blocks(el.childNodes, ctx);
      const rows = el.querySelectorAll("tr").map((tr) => {
        const cells = tr.childNodes.filter((c): c is HTMLElement => isEl(c) && ["td", "th"].includes(tagOf(c))).map((c) => blockNode(c, ctx)).join("");
        return cells ? `<tr>${cells}</tr>` : "";
      }).join("");
      return rows ? `<table><tbody>${rows}</tbody></table>` : "";
    }
    case "tr": return blocks(el.childNodes, ctx);
    case "td": case "th": {
      const span = (n: string) => {
        const v = parseInt(el.getAttribute(n) ?? "1", 10);
        return v > 1 && v < 100 ? ` ${n}="${v}"` : "";
      };
      const inner = hasBlockChild(el) ? blocks(el.childNodes, ctx) : `<p>${inlineChildren(el, ctx).trim()}</p>`;
      return `<${tag}${span("colspan")}${span("rowspan")}>${inner}</${tag}>`;
    }
    default: {
      // generic container (div, section, google-docs wrappers…): unwrap
      if (!hasBlockChild(el)) {
        const inline = wrap(inlineChildren(el, ctx), inlineFmt).trim();
        return inline.replace(/<br>|\s|&nbsp;/g, "") ? `<p${blockAttrs(el, true)}>${inline}</p>` : "";
      }
      return blocks(el.childNodes, ctx);
    }
  }
}

/** Clean clipboard HTML. Returns safe, semantic HTML for the editor's parse rules, or "" if nothing usable. */
export function cleanPastedHtml(html: string): string {
  if (!html) return "";
  const src = html
    .replace(/<!--[\s\S]*?-->/g, "") // comments incl. <!--[if gte mso 9]>…<![endif]--> and Start/EndFragment
    .replace(/<!\[(?:if|endif)[^\]]*\]>/gi, "") // downlevel-revealed conditionals <![if !supportLists]>
    .replace(/<\/?o:p[^>]*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|noscript)\b[\s\S]*?<\/\1\s*>/gi, "");
  const root = parse(src, { comment: false, blockTextElements: { script: false, noscript: false, style: false, pre: true } });
  const ctx: Ctx = { heading: false, pre: false };
  const out = blocks(root.childNodes, ctx);
  return out;
}
