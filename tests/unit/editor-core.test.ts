import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FONT_FAMILIES, fontKeyFromCss, isSafeHref, nearestFontSize } from "@/lib/editor/config";
import { assertEditorCompatible } from "@/lib/editor/pm-check";
import { renderDoc } from "@/lib/editor/renderer";
import { DOC_SCHEMA_VERSION, docSchema, migrateDoc } from "@/lib/editor/schema";

const para = (content: unknown[], attrs?: Record<string, unknown>) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content });
const txt = (text: string, marks?: unknown[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
const doc = (...content: unknown[]) => ({ type: "doc", content });
const html = (d: unknown) => renderToStaticMarkup(createElement(Fragment, null, renderDoc(d)));

/** What Tiptap actually emits (nulls for unset attrs, extra `class`/`type`/`colwidth` attrs). */
const editorOutput = doc(
  { type: "heading", attrs: { level: 1, textAlign: null, indent: 0, lineHeight: null }, content: [txt("Title")] },
  { type: "paragraph", attrs: { textAlign: "justify", indent: 2, lineHeight: "1.5" }, content: [
    txt("a", [{ type: "bold" }, { type: "italic" }, { type: "underline" }, { type: "strike" }]),
    txt("b", [{ type: "link", attrs: { href: "https://x.test/", target: "_blank", rel: "noopener noreferrer", class: null } }]),
    txt("c", [{ type: "textStyle", attrs: { fontFamily: "serif", fontSize: "28px", color: "#E31E27" } }]),
    txt("d", [{ type: "highlight", attrs: { color: "#C1F915" } }]),
    { type: "hardBreak" },
  ] },
  { type: "orderedList", attrs: { start: 1, type: null }, content: [{ type: "listItem", content: [para([txt("x")], { textAlign: null, indent: 0, lineHeight: null })] }] },
  { type: "bulletList", content: [{ type: "listItem", content: [para([txt("y")])] }] },
  { type: "blockquote", content: [para([txt("q")])] },
  { type: "horizontalRule" },
  { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [para([txt("h")])] }] }] },
);

describe("doc schema v1 (editor attrs)", () => {
  it("is still v1 and migrates v1 → v1 untouched", () => {
    expect(DOC_SCHEMA_VERSION).toBe(1);
    expect(migrateDoc(editorOutput, 1)).toBe(editorOutput);
    expect(() => migrateDoc({}, 0)).toThrow();
  });
  it("accepts every attribute the editor can emit, and the editor's ProseMirror schema agrees", () => {
    expect(docSchema.safeParse(editorOutput).success).toBe(true);
    expect(() => assertEditorCompatible(editorOutput)).not.toThrow();
  });
  it("strips unknown attributes from stored output", () => {
    const parsed = docSchema.parse(doc(para([txt("x", [{ type: "link", attrs: { href: "/a", class: "evil", onclick: "x()" } }])]))) as { content: Array<{ content: Array<{ marks: Array<{ attrs: Record<string, unknown> }> }> }> };
    expect(parsed.content[0]!.content[0]!.marks[0]!.attrs).not.toHaveProperty("class");
    expect(parsed.content[0]!.content[0]!.marks[0]!.attrs).not.toHaveProperty("onclick");
  });
  it.each([
    ["javascript: link", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]],
    ["data: link", [{ type: "link", attrs: { href: "data:text/html,x" } }]],
    ["protocol-relative link", [{ type: "link", attrs: { href: "//evil.test" } }]],
    ["unknown mark", [{ type: "sup" }]],
    ["font size too big", [{ type: "textStyle", attrs: { fontSize: "145px" } }]],
    ["font size too small", [{ type: "textStyle", attrs: { fontSize: "7px" } }]],
    ["font size wrong unit", [{ type: "textStyle", attrs: { fontSize: "2em" } }]],
    ["unlisted font", [{ type: "textStyle", attrs: { fontFamily: "Comic Sans MS" } }]],
    ["css-injection colour", [{ type: "textStyle", attrs: { color: "red; background:url(x)" } }]],
    ["named colour", [{ type: "highlight", attrs: { color: "red" } }]],
  ])("rejects %s", (_n, marks) => {
    expect(docSchema.safeParse(doc(para([txt("x", marks)]))).success).toBe(false);
  });
  it("rejects bad block attrs and unknown nodes", () => {
    expect(docSchema.safeParse(doc(para([txt("x")], { indent: 9 }))).success).toBe(false);
    expect(docSchema.safeParse(doc(para([txt("x")], { lineHeight: "9" }))).success).toBe(false);
    expect(docSchema.safeParse(doc(para([txt("x")], { lineHeight: "1; x" }))).success).toBe(false);
    expect(docSchema.safeParse(doc(para([txt("x")], { textAlign: "start" }))).success).toBe(false);
    expect(docSchema.safeParse(doc({ type: "codeBlock" })).success).toBe(false);
    expect(docSchema.safeParse(doc({ type: "iframe" })).success).toBe(false);
  });
  it("accepts typed line heights and sizes at the boundaries", () => {
    expect(docSchema.safeParse(doc(para([txt("x", [{ type: "textStyle", attrs: { fontSize: "8px" } }])], { lineHeight: "0.8" }))).success).toBe(true);
    expect(docSchema.safeParse(doc(para([txt("x", [{ type: "textStyle", attrs: { fontSize: "144px" } }])], { lineHeight: "2.5" }))).success).toBe(true);
  });
  it("editor-compatibility check rejects what ProseMirror cannot build", () => {
    expect(() => assertEditorCompatible(doc({ type: "script" }))).toThrow();
  });
});

describe("config helpers", () => {
  it("has at least six font families, each with a unique key", () => {
    expect(FONT_FAMILIES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(FONT_FAMILIES.map((f) => f.key)).size).toBe(FONT_FAMILIES.length);
  });
  it("maps CSS stacks and common names to keys", () => {
    expect(fontKeyFromCss(FONT_FAMILIES[2]!.css)).toBe("serif");
    expect(fontKeyFromCss("Georgia, serif")).toBe("serif");
    expect(fontKeyFromCss('"Courier New", monospace')).toBe("mono");
    expect(fontKeyFromCss("Calibri, sans-serif")).toBeNull();
  });
  it("snaps to the nearest preset size and applies the link rule", () => {
    expect(nearestFontSize(21)).toBe(20);
    expect(nearestFontSize(200)).toBe(72);
    expect(isSafeHref("mailto:a@b.test")).toBe(true);
    expect(isSafeHref("  javascript:alert(1)")).toBe(false);
    expect(isSafeHref("//x.test")).toBe(false);
  });
});

describe("renderer output for every mark, node and attribute", () => {
  const out = html(editorOutput);
  it("marks", () => {
    expect(out).toContain("<strong>");
    expect(out).toContain("<em>");
    expect(out).toContain("<u>");
    expect(out).toContain("<s>");
    expect(out).toContain('href="https://x.test/"');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain("font-family:var(--font-source-serif)");
    expect(out).toContain("font-size:28px");
    expect(out).toContain("color:#E31E27");
    expect(out).toContain("<mark");
    expect(out).toContain("background-color:#C1F915");
    expect(out).toContain("<br/>");
  });
  it("block attrs and nodes", () => {
    expect(out).toContain("<h1>Title</h1>");
    expect(out).toContain("text-align:justify");
    expect(out).toContain("margin-inline-start:4rem");
    expect(out).toContain("line-height:1.5");
    expect(out).toContain("<ol>");
    expect(out).toContain("<ul>");
    expect(out).toContain("<blockquote>");
    expect(out).toContain("<hr/>");
    expect(out).toContain("<table>");
    expect(out).toContain('<th scope="col">');
  });
  it("never emits an unlisted font or unsafe style, and invalid docs render nothing", () => {
    expect(html(doc(para([txt("x", [{ type: "textStyle", attrs: { fontFamily: "evil; x:y" } }])])))).toBe("");
    expect(html(doc(para([txt("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }])])))).toBe("");
  });
});
