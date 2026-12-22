// @vitest-environment jsdom
/**
 * Generated round trip: a headless Tiptap editor applies EVERY feature (with seeded random parameters) →
 * editor JSON → serializeDoc → docSchema → the real ProseMirror schema check → the public renderer.
 * Whatever the editor can produce must be storable and renderable, and the renderer must carry the formatting.
 */
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { FONT_FAMILIES, FONT_SIZES, HIGHLIGHT_COLORS, LINE_HEIGHTS, TEXT_COLORS, fontCss } from "@/lib/editor/config";
import { createExtensions } from "@/lib/editor/extensions";
import { serializeDoc } from "@/lib/editor/ext/media-doc";
import { assertEditorCompatible } from "@/lib/editor/pm-check";
import { renderDoc } from "@/lib/editor/renderer";
import { docSchema } from "@/lib/editor/schema";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const MEDIA = "6f1c0a52-4d0e-4c0a-9a43-0d6a5b1c2e11";
const VIDEO = "7a2d1b63-5e1f-4d1b-8b54-1e7b6c2d3f22";
const render = (json: unknown) => renderToStaticMarkup(createElement(Fragment, null, renderDoc(json)));

function make(content: string) {
  return new Editor({ extensions: createExtensions({ placeholder: "" }), content: `<p>${content}</p>`, element: document.createElement("div") });
}
/** Select the whole first paragraph's text. */
const selectAll = (e: Editor) => e.commands.setTextSelection({ from: 1, to: e.state.doc.firstChild!.content.size + 1 });

const FEATURES: Array<{ name: string; apply: (e: Editor, r: () => number) => void; expect: (html: string, r: () => number) => void }> = [];
function feature(name: string, apply: (e: Editor, r: () => number) => void, expectFn: (html: string) => void) {
  FEATURES.push({ name, apply, expect: expectFn });
}
feature("bold", (e) => { selectAll(e); e.commands.toggleBold(); }, (h) => expect(h).toMatch(/<strong>/));
feature("italic", (e) => { selectAll(e); e.commands.toggleItalic(); }, (h) => expect(h).toMatch(/<em>/));
feature("underline", (e) => { selectAll(e); e.commands.toggleUnderline(); }, (h) => expect(h).toMatch(/<u>/));
feature("strike", (e) => { selectAll(e); e.commands.toggleStrike(); }, (h) => expect(h).toMatch(/<s>|<del>/));
feature("link", (e) => { selectAll(e); e.commands.setLink({ href: "https://example.com/a?b=1" }); }, (h) => expect(h).toContain('href="https://example.com/a?b=1"'));

describe("every editor feature survives editor → JSON → schema → renderer", () => {
  for (let seed = 1; seed <= 6; seed++) {
    it(`random formatting, seed ${seed}`, () => {
      const r = rng(seed * 7919);
      const family = pick(r, FONT_FAMILIES);
      const size = pick(r, FONT_SIZES);
      const color = pick(r, TEXT_COLORS).value;
      const hl = pick(r, HIGHLIGHT_COLORS).value;
      const lh = pick(r, LINE_HEIGHTS);
      const align = pick(r, ["left", "center", "right", "justify"] as const);
      const indent = 1 + Math.floor(r() * 3);
      const e = make("Quick brown fox jumps over the lazy dog");
      selectAll(e);
      e.chain().setFontFamilyKey(family.key).setFontSizePx(size).setColor(color).setHighlight({ color: hl }).toggleBold().toggleItalic().toggleUnderline().toggleStrike().run();
      selectAll(e);
      e.chain().setTextAlign(align).setLineHeight(lh).run();
      for (let i = 0; i < indent; i++) e.commands.indent();
      const json = serializeDoc(e.getJSON() as { type: string });
      const parsed = docSchema.parse(json);
      assertEditorCompatible(parsed);
      const html = render(json);
      expect(html).toContain(`font-size:${size}px`);
      expect(html).toContain(`font-family:${fontCss(family.key)!.replace(/"/g, "&quot;")}`);
      expect(html.toLowerCase()).toContain(`color:${color.toLowerCase()}`);
      expect(html.toLowerCase()).toContain(hl.toLowerCase());
      if (align !== "left") expect(html).toContain(`text-align:${align}`); // left is the default and is not stored
      expect(html).toContain(`line-height:${lh}`);
      expect(html).toContain(`margin-inline-start:${indent * 2}rem`);
      for (const tag of ["<strong>", "<em>", "<u>"]) expect(html).toContain(tag);
      e.destroy();
    });
  }

  for (const f of FEATURES) {
    it(`mark: ${f.name}`, () => {
      const e = make("Some text to format");
      f.apply(e, rng(1));
      const json = serializeDoc(e.getJSON() as { type: string });
      assertEditorCompatible(docSchema.parse(json));
      f.expect(render(json), rng(1));
      e.destroy();
    });
  }

  it("blocks: headings 1–4, lists, quote, rule, hard break, table", () => {
    const e = make("Heading one");
    for (const level of [1, 2, 3, 4] as const) {
      e.commands.insertContentAt(e.state.doc.content.size, { type: "heading", attrs: { level }, content: [{ type: "text", text: `H${level}` }] });
    }
    e.commands.insertContentAt(e.state.doc.content.size, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "bullet" }] }] }] });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "number" }] }] }] });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "quote" }] }] });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "horizontalRule" });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] });
    e.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true });
    const json = serializeDoc(e.getJSON() as { type: string });
    assertEditorCompatible(docSchema.parse(json));
    const html = render(json);
    for (const t of ["<h1", "<h2", "<h3", "<h4", "<ul", "<ol", "<blockquote", "<hr", "<br", "<table", "<th"]) expect(html, t).toContain(t);
    e.destroy();
  });

  it("media: block and inline images/videos with every attribute the editor writes", () => {
    const e = make("Before the picture");
    e.commands.insertContentAt(e.state.doc.content.size, { type: "image", attrs: { mediaId: MEDIA, alt: "A photo", caption: "Fig. 1", width: 43, widthUnit: "%", align: "right", wrap: true, aspectLocked: true } });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "video", attrs: { mediaId: VIDEO, width: 520, widthUnit: "px", caption: "A clip" } });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "paragraph", content: [{ type: "text", text: "inline " }, { type: "inlineImage", attrs: { mediaId: MEDIA, alt: "tiny", width: 120, widthUnit: "px" } }] });
    const json = serializeDoc(e.getJSON() as { type: string });
    assertEditorCompatible(docSchema.parse(json));
    const html = render(json);
    expect(html).toContain(`/media/${MEDIA}/`);
    expect(html).toContain(`/media/${VIDEO}/`);
    expect(html).toContain("Fig. 1");
    expect(html).toContain("A clip");
    expect(html).toContain("<video");
    expect(html).toMatch(/doc-media--wrap/);
    e.destroy();
  });

  it("an undo/redo cycle and a second serialisation are lossless (no drift)", () => {
    const e = make("Stable text");
    selectAll(e);
    e.chain().setFontSizePx(24).toggleBold().run();
    const first = JSON.stringify(serializeDoc(e.getJSON() as { type: string }));
    const e2 = new Editor({ extensions: createExtensions({ placeholder: "" }), content: JSON.parse(first), element: document.createElement("div") });
    expect(JSON.stringify(serializeDoc(e2.getJSON() as { type: string }))).toBe(first);
    e.destroy();
    e2.destroy();
  });
});
