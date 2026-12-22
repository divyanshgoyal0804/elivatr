import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getSchema } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { createExtensions } from "@/lib/editor/extensions";
import { convertLayout, insertBlockMedia, insertInlineMedia, moveBlockMedia } from "@/lib/editor/ext/media-commands";
import { countPendingNodes, serializeDoc } from "@/lib/editor/ext/media-doc";
import { mediaCssVars, pickSrcset, resetSize } from "@/lib/editor/media-size";
import { renderDoc } from "@/lib/editor/renderer";
import fs from "node:fs";
import { cleanAlt, htmlToDoc } from "@/lib/editor/html-to-doc";
import { docSchema, imageAttrsSchema, videoAttrsSchema } from "@/lib/editor/schema";

const ID = "6f1c1b0e-8c1e-4e0c-9f0a-1d2e3f4a5b6c";
const ID2 = "7f1c1b0e-8c1e-4e0c-9f0a-1d2e3f4a5b6d";
const schema = getSchema(createExtensions());
const txt = (text: string) => ({ type: "text", text });
const p = (...c: unknown[]) => ({ type: "paragraph", content: c });
const make = (...blocks: unknown[]) => PMNode.fromJSON(schema, { type: "doc", content: blocks.map((b) => (b instanceof PMNode ? b.toJSON() : b)) });
const stateAt = (doc: PMNode, pos: number) => EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
const img = (attrs: Record<string, unknown> = {}) => schema.nodes.image!.create({ mediaId: ID, ...attrs });
const names = (d: PMNode) => d.content.content.map((n) => n.type.name);

describe("media attrs schema", () => {
  it("accepts a normal image and applies defaults", () => {
    const r = imageAttrsSchema.parse({ mediaId: ID });
    expect(r).toMatchObject({ widthUnit: "%", align: "center", wrap: false, layout: "block", fit: "cover", aspectLocked: true, alt: "" });
  });
  it("rejects blob:/data:/http mediaIds and URL-like text fields", () => {
    for (const bad of ["blob:http://x/1", "data:image/png;base64,AAAA", "https://evil.test/a.png", "/media/x/"]) {
      expect(imageAttrsSchema.safeParse({ mediaId: bad }).success).toBe(false);
    }
    expect(imageAttrsSchema.safeParse({ mediaId: ID, alt: "blob:http://x/1" }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, caption: "data:text/html,hi" }).success).toBe(false);
    expect(videoAttrsSchema.safeParse({ mediaId: ID, posterId: "http://x/p.png" }).success).toBe(false);
    expect(videoAttrsSchema.safeParse({ mediaId: ID, tracks: [{ mediaId: "blob:x", label: "en", srclang: "en" }] }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, caption: "A normal caption, see https://elivatr.com" }).success).toBe(true);
  });
  it("enforces ranges", () => {
    expect(imageAttrsSchema.safeParse({ mediaId: ID, width: 0 }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, width: -4 }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, width: 120, widthUnit: "%" }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, width: 120, widthUnit: "px" }).success).toBe(true);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, width: 99999, widthUnit: "px" }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, focal: { x: 1.2, y: 0.5 } }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, focal: { x: 0.2, y: 0.5 } }).success).toBe(true);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, align: "justify" }).success).toBe(false);
    expect(imageAttrsSchema.safeParse({ mediaId: ID, ratio: 0 }).success).toBe(false);
  });
  it("accepts inline media inside paragraphs and strips unknown attrs such as src", () => {
    const r = docSchema.parse({ type: "doc", content: [p(txt("a "), { type: "inlineImage", attrs: { mediaId: ID, layout: "inline", src: "blob:x" } })] });
    const node = (r.content[0] as { content: Array<{ attrs?: Record<string, unknown> }> }).content[1]!;
    expect(node.attrs).not.toHaveProperty("src");
  });
});

describe("renderer", () => {
  const html = (d: unknown, media?: Map<string, unknown>) => renderToStaticMarkup(createElement(Fragment, null, renderDoc(d, { media: media as never })));
  const media = new Map([[ID, { width: 2000, height: 1000, variants: [480, 960, 1600], mime: "image/jpeg" }], [ID2, { width: 1280, height: 720, mime: "video/mp4" }]]);
  it("image: figure, srcset from variants, lazy, dimensions, caption, width var", () => {
    const out = html({ type: "doc", content: [{ type: "image", attrs: { mediaId: ID, alt: "A cat", caption: "Cat", width: 43, widthUnit: "%", align: "left", wrap: true } }] }, media);
    expect(out).toContain("<figure");
    expect(out).toContain("doc-media--wrap");
    expect(out).toContain("doc-media--left");
    expect(out).toContain(`src="/media/${ID}/w960/"`);
    expect(out).toContain(`/media/${ID}/w480/ 480w`);
    expect(out).toContain(`/media/${ID}/w1600/ 1600w`);
    expect(out).toContain(`/media/${ID}/ 2000w`);
    expect(out).toContain('sizes="(max-width: 640px) 100vw,');
    expect(out).toContain('width="2000"');
    expect(out).toContain('height="1000"');
    expect(out).toContain('loading="lazy"');
    expect(out).toContain('decoding="async"');
    expect(out).toContain('alt="A cat"');
    expect(out).toContain("--w:43%");
    expect(out).toContain("<figcaption>Cat</figcaption>");
  });
  it("px widths are capped at the column; null width falls back to natural width capped at 100%", () => {
    expect(mediaCssVars({ width: 520, widthUnit: "px" })["--w"]).toBe("min(520px, 100%)");
    expect(mediaCssVars({ width: 520, widthUnit: "px" })["--wm"]).toBe("min(520px, 100%)");
    expect(mediaCssVars({ width: 43, widthUnit: "%" })["--wm"]).toBe("100%");
    expect(mediaCssVars({}, 800)["--w"]).toBe("min(800px, 100%)");
    expect(mediaCssVars({ width: 400, widthUnit: "%" })["--w"]).toBe("100%");
  });
  it("wrap only applies to left/right; centre never floats", () => {
    const out = html({ type: "doc", content: [{ type: "image", attrs: { mediaId: ID, align: "center", wrap: true } }] }, media);
    expect(out).not.toContain("doc-media--wrap");
  });
  it("custom frame uses --ratio / fit / focal", () => {
    const out = html({ type: "doc", content: [{ type: "image", attrs: { mediaId: ID, aspectLocked: false, ratio: 1.5, fit: "contain", focal: { x: 0.25, y: 0.75 } } }] }, media);
    expect(out).toContain("doc-media--frame");
    expect(out).toContain("--ratio:1.5");
    expect(out).toContain("--fit:contain");
    expect(out).toContain("--fx:25%");
  });
  it("video: controls, metadata preload, never autoplay/muted/loop, poster, tracks, caption", () => {
    const out = html({ type: "doc", content: [{ type: "video", attrs: { mediaId: ID2, posterId: ID, width: 520, widthUnit: "px", caption: "Demo", tracks: [{ mediaId: ID, label: "English", srclang: "en", kind: "captions" }] } }] }, media);
    expect(out).toContain("<video");
    expect(out).toContain("controls");
    expect(out).toContain('preload="metadata"');
    expect(out).toMatch(/playsinline/i);
    expect(out).not.toMatch(/autoplay|muted|loop/i);
    expect(out).toContain(`poster="/media/${ID}/"`);
    expect(out).toContain(`<source src="/media/${ID2}/" type="video/mp4"`);
    expect(out).toMatch(new RegExp(`<track src="/media/${ID}/" label="English" srclang="en"`, "i"));
    expect(out).toContain('kind="captions"');
    expect(out).toContain("--w:min(520px, 100%)");
    expect(out).toContain("<figcaption>Demo</figcaption>");
  });
  it("inline media renders inside the paragraph as a span (no figure in <p>)", () => {
    const out = html({ type: "doc", content: [p(txt("before "), { type: "inlineImage", attrs: { mediaId: ID, layout: "inline" } }, txt(" after"))] }, media);
    expect(out).toMatch(/<p[^>]*>before <span class="doc-media[^"]*doc-media--inline/);
    expect(out).not.toContain("<figure");
  });
  it("srcset helper falls back to the original when there are no variants", () => {
    const u = (id: string, v?: string) => (v ? `/media/${id}/${v}/` : `/media/${id}/`);
    expect(pickSrcset(ID, [], 800, u)).toEqual({ src: `/media/${ID}/`, srcset: undefined });
  });
  it("reset: natural size when it fits, fit-to-column when larger", () => {
    expect(resetSize(400, 720)).toEqual({ width: 400, widthUnit: "px" });
    expect(resetSize(2000, 720)).toEqual({ width: 100, widthUnit: "%" });
  });
});

describe("insertion", () => {
  it("block insert mid-sentence splits the paragraph at the caret", () => {
    const doc = make(p(txt("First sentence. Second sentence.")));
    const state = stateAt(doc, 1 + "First sentence.".length);
    const tr = insertBlockMedia(state.tr, img());
    expect(names(tr.doc)).toEqual(["paragraph", "image", "paragraph"]);
    expect(tr.doc.child(0).textContent).toBe("First sentence.");
    expect(tr.doc.child(2).textContent).toBe("Second sentence.");
    expect(tr.selection).toBeInstanceOf(NodeSelection);
  });
  it("inserts before the first paragraph (caret at start), after the last (caret at end), and replaces an empty paragraph", () => {
    const doc = make(p(txt("Hello")));
    expect(names(insertBlockMedia(stateAt(doc, 1).tr, img()).doc)).toEqual(["image", "paragraph"]);
    expect(names(insertBlockMedia(stateAt(doc, 6).tr, img()).doc)).toEqual(["paragraph", "image"]);
    const empty = make(p(), p(txt("x")));
    expect(names(insertBlockMedia(stateAt(empty, 1).tr, img()).doc)).toEqual(["image", "paragraph"]);
  });
  it("two inserts in a row stack in order; a block can go between paragraphs (gap)", () => {
    const doc = make(p(txt("A")), p(txt("B")));
    let s = EditorState.create({ doc, selection: TextSelection.create(doc, 2) });
    s = s.apply(insertBlockMedia(s.tr, img({ mediaId: ID })));
    s = s.apply(insertBlockMedia(s.tr, img({ mediaId: ID2 })));
    expect(names(s.doc)).toEqual(["paragraph", "image", "image", "paragraph"]);
    expect(s.doc.child(1).attrs.mediaId).toBe(ID);
    expect(s.doc.child(2).attrs.mediaId).toBe(ID2);
  });
  it("inline insert stays inside the paragraph", () => {
    const doc = make(p(txt("Hello world")));
    const state = stateAt(doc, 6);
    const tr = insertInlineMedia(state.tr, schema.nodes.inlineImage!.create({ mediaId: ID, layout: "inline" }), state);
    expect(names(tr.doc)).toEqual(["paragraph"]);
    expect(tr.doc.child(0).childCount).toBe(3);
  });
  it("inserts inside a list item without breaking the schema", () => {
    const doc = make({ type: "bulletList", content: [{ type: "listItem", content: [p(txt("item"))] }] });
    const tr = insertBlockMedia(stateAt(doc, 2).tr, img());
    expect(() => tr.doc.check()).not.toThrow();
  });
});

describe("move and layout commands", () => {
  const three = () => make(p(txt("A")), img({ mediaId: ID }), schema.nodes.video!.create({ mediaId: ID2 }), p(txt("Z")));
  it("moves a block media up and down past its neighbour; no-op at the edges", () => {
    const doc = three();
    let s = EditorState.create({ doc, selection: NodeSelection.create(doc, doc.child(0).nodeSize + doc.child(1).nodeSize) }); // the video
    const tr = s.tr;
    expect(moveBlockMedia(tr, "up")).toBe(true);
    expect(names(tr.doc)).toEqual(["paragraph", "video", "image", "paragraph"]);
    s = s.apply(tr);
    expect((s.selection as NodeSelection).node.type.name).toBe("video");
    const down = s.tr;
    expect(moveBlockMedia(down, "down")).toBe(true);
    expect(names(down.doc)).toEqual(["paragraph", "image", "video", "paragraph"]);
    const first = EditorState.create({ doc: make(img(), p(txt("x"))), selection: NodeSelection.create(make(img(), p(txt("x"))), 0) });
    expect(moveBlockMedia(first.tr, "up")).toBe(false);
  });
  it("converts block → inline (into the previous paragraph) and back (splitting)", () => {
    const doc = make(p(txt("Hello")), img());
    const s = EditorState.create({ doc, selection: NodeSelection.create(doc, doc.child(0).nodeSize) });
    const tr = s.tr;
    expect(convertLayout(tr, s, "inline")).toBe(true);
    expect(names(tr.doc)).toEqual(["paragraph"]);
    expect(tr.doc.child(0).lastChild!.type.name).toBe("inlineImage");
    const s2 = s.apply(tr);
    const tr2 = s2.tr;
    expect(convertLayout(tr2, s2, "block")).toBe(true);
    expect(names(tr2.doc)).toEqual(["paragraph", "image"]);
    expect(() => tr2.doc.check()).not.toThrow();
  });
});

describe("serialisation of pending uploads", () => {
  it("drops nodes without a mediaId, strips pendingId, keeps the rest", () => {
    const d: { type: string; content: unknown[] } = {
      type: "doc",
      content: [
        p(txt("keep")),
        { type: "image", attrs: { mediaId: null, pendingId: "p1" } },
        { type: "video", attrs: { mediaId: ID, pendingId: "p2", width: 520, widthUnit: "px" } },
        p(txt("a"), { type: "inlineImage", attrs: { mediaId: null, pendingId: "p3" } }),
      ],
    };
    expect(countPendingNodes(d as never)).toBe(2);
    const out = serializeDoc(d as never) as { content: Array<{ type: string; attrs?: unknown; content?: unknown[] }> };
    expect(out.content).toHaveLength(3);
    expect(out.content![1]).toEqual({ type: "video", attrs: { mediaId: ID, width: 520, widthUnit: "px" } });
    expect(out.content![2]!.content).toHaveLength(1);
    expect(docSchema.safeParse(out).success).toBe(true);
  });
});

describe("split trims boundary spaces", () => {
  it("removes one space on each side of the caret when splitting mid-sentence", () => {
    const doc = make(p(txt("One. Two.")));
    // caret between "One." and " Two." and also with a space before the caret
    const tr = insertBlockMedia(stateAt(doc, 1 + "One. ".length).tr, img());
    expect(tr.doc.child(0).textContent).toBe("One.");
    expect(tr.doc.child(2).textContent).toBe("Two.");
  });
});

describe("importer compatibility with the stricter schema", () => {
  it("cleanAlt truncates and drops URL-like alt text", () => {
    expect(cleanAlt("https://x.test/a.jpg")).toBe("");
    expect(cleanAlt("data:image/png;base64,AA")).toBe("");
    expect(cleanAlt("  A   cat \n sleeping ")).toBe("A cat sleeping");
    expect(cleanAlt("x".repeat(900))).toHaveLength(600);
  });
  it("both imported posts (content/import/posts.json) still validate", async () => {
    const data = JSON.parse(fs.readFileSync("content/import/posts.json", "utf8")) as { posts: Array<{ bodyHtml: string }> };
    expect(data.posts.length).toBeGreaterThan(0);
    for (const post of data.posts) {
      const doc = await htmlToDoc(post.bodyHtml, async () => ID);
      expect(docSchema.safeParse(doc).success).toBe(true);
      expect(() => PMNode.fromJSON(schema, doc).check()).not.toThrow();
    }
  });
  it("accepts null caption/width/height from older docs", () => {
    expect(imageAttrsSchema.safeParse({ mediaId: ID, caption: null, width: null, height: null, alt: "" }).success).toBe(true);
  });
});
