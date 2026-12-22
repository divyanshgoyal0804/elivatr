import type { CSSProperties, ReactNode } from "react";
import { COLOR_RE, INDENT_MAX, INDENT_REM, fontCss, isValidFontSize, isValidLineHeight } from "./config";
import { mediaClassNames, mediaCssVars, pickSrcset, round } from "./media-size";
import { docSchema, type DocNode, type Mark } from "./schema";

export interface RenderMediaInfo {
  width?: number | null;
  height?: number | null;
  /** widths (px) of the generated variants, e.g. [480, 960]; drives srcset */
  variants?: number[] | null;
  mime?: string | null;
}
export interface RenderOptions {
  /** media id → intrinsic size (for width/height attrs, avoids layout shift). */
  media?: ReadonlyMap<string, RenderMediaInfo>;
  /** URL builder for a media id (+ optional variant like "w960"). */
  mediaUrl?: (id: string, variant?: string) => string;
}

const defaultUrl = (id: string, variant?: string) => (variant ? `/media/${id}/${variant}/` : `/media/${id}/`);

function blockStyle(a: Record<string, unknown> | undefined): CSSProperties | undefined {
  if (!a) return undefined;
  const s: CSSProperties = {};
  if (typeof a.textAlign === "string" && a.textAlign !== "left") s.textAlign = a.textAlign as CSSProperties["textAlign"];
  if (typeof a.indent === "number" && a.indent > 0 && a.indent <= INDENT_MAX) s.marginInlineStart = `${a.indent * INDENT_REM}rem`;
  if (typeof a.lineHeight === "string" && isValidLineHeight(a.lineHeight)) s.lineHeight = a.lineHeight;
  return Object.keys(s).length ? s : undefined;
}


function applyMarks(text: ReactNode, marks: Mark[] | undefined, key: string): ReactNode {
  let node = text;
  for (const m of marks ?? []) {
    switch (m.type) {
      case "bold": node = <strong key={key}>{node}</strong>; break;
      case "italic": node = <em key={key}>{node}</em>; break;
      case "underline": node = <u key={key}>{node}</u>; break;
      case "strike": node = <s key={key}>{node}</s>; break;
      case "link": {
        const external = /^https?:\/\//i.test(m.attrs.href) || m.attrs.target === "_blank";
        node = (
          <a key={key} href={m.attrs.href} {...(m.attrs.target === "_blank" ? { target: "_blank" } : {})} {...(external && m.attrs.target === "_blank" ? { rel: "noopener noreferrer" } : {})}>
            {node}
          </a>
        );
        break;
      }
      case "textStyle": {
        const style: CSSProperties = {};
        const { fontFamily, fontSize, color } = m.attrs;
        const css = fontCss(fontFamily);
        if (css) style.fontFamily = css;
        if (fontSize && isValidFontSize(fontSize)) style.fontSize = fontSize;
        if (color && COLOR_RE.test(color)) style.color = color;
        node = Object.keys(style).length ? <span key={key} style={style}>{node}</span> : node;
        break;
      }
      case "highlight": {
        const c = m.attrs.color;
        node = <mark key={key} style={c && COLOR_RE.test(c) ? { backgroundColor: c, color: "inherit" } : undefined}>{node}</mark>;
        break;
      }
    }
  }
  return node;
}

const COLUMN_PX = 720; // nominal article column, only used to size the `sizes` hint
const asTracks = (v: unknown) => (Array.isArray(v) ? (v as Array<{ mediaId: string; label: string; srclang: string; kind: string }>) : []);

function mediaFrame(a: Record<string, unknown>, info: RenderMediaInfo | undefined, inline: boolean) {
  const style = mediaCssVars(a as never, info?.width) as CSSProperties;
  return { className: mediaClassNames({ ...a, layout: inline ? "inline" : "block" } as never), style };
}

function renderImage(a: Record<string, unknown>, key: string, o: RenderOptions, inline: boolean): ReactNode {
  if (typeof a.mediaId !== "string") return null;
  const url = o.mediaUrl ?? defaultUrl;
  const info = o.media?.get(a.mediaId);
  const { className, style } = mediaFrame(a, info, inline);
  const { src, srcset } = pickSrcset(a.mediaId, info?.variants ?? undefined, info?.width, url);
  const w = typeof a.width === "number" ? a.width : null;
  const sizes = srcset
    ? `(max-width: 640px) 100vw, ${w == null ? `${COLUMN_PX}px` : a.widthUnit === "px" ? `${round(w)}px` : `${round((COLUMN_PX * Math.min(w, 100)) / 100)}px`}`
    : undefined;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={src} srcSet={srcset} sizes={sizes} alt={typeof a.alt === "string" ? a.alt : ""} width={info?.width ?? undefined} height={info?.height ?? undefined} loading="lazy" decoding="async" />;
  const caption = !inline && typeof a.caption === "string" && a.caption ? <figcaption>{a.caption}</figcaption> : null;
  return inline ? (
    <span key={key} className={className} style={style}>{img}</span>
  ) : (
    <figure key={key} className={className} style={style}>{img}{caption}</figure>
  );
}

function renderVideo(a: Record<string, unknown>, key: string, o: RenderOptions, inline: boolean): ReactNode {
  if (typeof a.mediaId !== "string") return null;
  const url = o.mediaUrl ?? defaultUrl;
  const info = o.media?.get(a.mediaId);
  const { className, style } = mediaFrame(a, info, inline);
  // Never autoplay, never muted-autoplay: controls always, metadata only.
  const video = (
    <video controls preload="metadata" playsInline poster={typeof a.posterId === "string" ? url(a.posterId) : undefined} width={info?.width ?? undefined} height={info?.height ?? undefined}>
      <source src={url(a.mediaId)} type={info?.mime ?? undefined} />
      {asTracks(a.tracks).map((t, i) => (
        <track key={i} src={url(t.mediaId)} label={t.label} srcLang={t.srclang} kind={t.kind} />
      ))}
    </video>
  );
  const caption = !inline && typeof a.caption === "string" && a.caption ? <figcaption>{a.caption}</figcaption> : null;
  return inline ? (
    <span key={key} className={className} style={style}>{video}</span>
  ) : (
    <figure key={key} className={className} style={style}>{video}{caption}</figure>
  );
}

function renderNode(n: DocNode, key: string, o: RenderOptions): ReactNode {
  const a = n.attrs as Record<string, unknown> | undefined;
  const kids = (): ReactNode[] => (n.content ?? []).map((c, i) => renderNode(c, `${key}.${i}`, o));
  switch (n.type) {
    case "text": return applyMarks(n.text, n.marks, key);
    case "hardBreak": return <br key={key} />;
    case "paragraph": return <p key={key} style={blockStyle(a)}>{kids()}</p>;
    case "heading": {
      const level = Math.min(Math.max(Number(a?.level ?? 2), 1), 4);
      const Tag = `h${level}` as "h1" | "h2" | "h3" | "h4";
      return <Tag key={key} style={blockStyle(a)}>{kids()}</Tag>;
    }
    case "bulletList": return <ul key={key}>{kids()}</ul>;
    case "orderedList": return <ol key={key} start={typeof a?.start === "number" && a.start !== 1 ? a.start : undefined}>{kids()}</ol>;
    case "listItem": return <li key={key}>{kids()}</li>;
    case "blockquote": return <blockquote key={key}>{kids()}</blockquote>;
    case "horizontalRule": return <hr key={key} />;
    case "table": return <div key={key} className="doc-table"><table><tbody>{kids()}</tbody></table></div>;
    case "tableRow": return <tr key={key}>{kids()}</tr>;
    case "tableCell": return <td key={key} colSpan={Number(a?.colspan) > 1 ? Number(a?.colspan) : undefined} rowSpan={Number(a?.rowspan) > 1 ? Number(a?.rowspan) : undefined}>{kids()}</td>;
    case "tableHeader": return <th key={key} scope="col">{kids()}</th>;
    case "image": return a ? renderImage(a, key, o, false) : null;
    case "inlineImage": return a ? renderImage(a, key, o, true) : null;
    case "video": return a ? renderVideo(a, key, o, false) : null;
    case "inlineVideo": return a ? renderVideo(a, key, o, true) : null;
    default: return null;
  }
}

/** Validates then renders a doc to React elements (no raw HTML is ever injected). Invalid docs render nothing. */
export function renderDoc(input: unknown, options: RenderOptions = {}): ReactNode {
  const parsed = docSchema.safeParse(input);
  if (!parsed.success) return null;
  return (parsed.data.content as DocNode[]).map((n, i) => renderNode(n, String(i), options));
}
