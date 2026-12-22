import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { htmlToDoc } from "@/lib/editor/html-to-doc";
import { renderDoc } from "@/lib/editor/renderer";
import { collectMediaIds, docSchema, parseDoc } from "@/lib/editor/schema";

const ID = "11111111-1111-4111-8111-111111111111";
const resolve = async () => ID;

describe("doc schema", () => {
  it("accepts a rich document", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2, textAlign: "center" }, content: [{ type: "text", text: "Hi" }] },
        { type: "paragraph", attrs: { indent: 1, lineHeight: "1.8" }, content: [
          { type: "text", text: "a", marks: [{ type: "bold" }, { type: "link", attrs: { href: "https://x.test", target: "_blank" } }, { type: "textStyle", attrs: { color: "#ff0000", fontSize: "18px" } }, { type: "highlight", attrs: { color: "#c1f915" } }] },
          { type: "hardBreak" },
        ] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] },
        { type: "image", attrs: { mediaId: ID, alt: "x", width: 50, widthUnit: "%", align: "left", wrap: true } },
        { type: "video", attrs: { mediaId: ID, posterId: ID, tracks: [{ mediaId: ID, label: "English", srclang: "en", kind: "captions" }] } },
      ],
    };
    expect(docSchema.safeParse(doc).success).toBe(true);
    expect(collectMediaIds(parseDoc(doc))).toEqual([ID]);
  });
  it("rejects bad input", () => {
    expect(docSchema.safeParse({ type: "doc", content: [{ type: "heading", attrs: { level: 7 } }] }).success).toBe(false);
    expect(docSchema.safeParse({ type: "doc", content: [{ type: "script" }] }).success).toBe(false);
    expect(docSchema.safeParse({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] }).success).toBe(false);
    expect(docSchema.safeParse({ type: "doc", content: [{ type: "image", attrs: { mediaId: "nope" } }] }).success).toBe(false);
  });
});

describe("html → doc", () => {
  it("preserves headings, emphasis, lists, links, images and tables", async () => {
    const html = `<img src="https://e.test/a.jpg" alt="A &amp; B" width="10" height="10"><h2>Title\n</h2><p> Hello <strong>bold <em>it</em></strong> <a href="https://elivatr.com/">link</a>.<br>Next</p><ol><li><p><b>One:</b> text</p></li><li>Two</li></ol><h6>Deep</h6><table><tbody><tr><td><p><b>X</b></p></td><td><p>Y</p></td></tr></tbody></table>`;
    const doc = await htmlToDoc(html, resolve);
    const types = doc.content.map((n) => n.type);
    expect(types).toEqual(["image", "heading", "paragraph", "orderedList", "heading", "table"]);
    expect(doc.content[0]!.attrs).toMatchObject({ mediaId: ID, alt: "A & B" });
    expect(doc.content[1]).toMatchObject({ attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] });
    expect(doc.content[4]).toMatchObject({ attrs: { level: 4 } });
    const p = doc.content[2]!;
    expect(p.content![0]).toMatchObject({ text: "Hello " });
    expect(p.content!.some((n) => n.type === "hardBreak")).toBe(true);
    expect(JSON.stringify(p)).toContain('"href":"https://elivatr.com/"');
    expect(docSchema.safeParse(doc).success).toBe(true);
  });
  it("drops unsafe links but keeps their text", async () => {
    const doc = await htmlToDoc(`<p><a href="javascript:alert(1)">x</a></p>`, resolve);
    expect(JSON.stringify(doc)).not.toContain("javascript");
    expect(doc.content[0]).toMatchObject({ content: [{ text: "x" }] });
  });
});

describe("renderer", () => {
  it("renders React elements, escapes text, no raw HTML", () => {
    const doc = { type: "doc", content: [
      { type: "paragraph", attrs: { textAlign: "center" }, content: [{ type: "text", text: "<script>alert(1)</script>", marks: [{ type: "bold" }] }] },
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "H" }] },
      { type: "image", attrs: { mediaId: ID, alt: "alt", caption: "cap" } },
    ] };
    const html = renderToStaticMarkup(createElement(Fragment, null, renderDoc(doc, { media: new Map([[ID, { width: 4, height: 3 }]]) })));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>");
    expect(html).toContain("<h3>H</h3>");
    expect(html).toContain(`src="/media/${ID}/"`);
    expect(html).toContain("<figcaption>cap</figcaption>");
    expect(html).toContain('width="4"');
  });
  it("renders nothing for an invalid doc", () => {
    expect(renderDoc({ type: "doc", content: [{ type: "evil" }] })).toBeNull();
  });
});
