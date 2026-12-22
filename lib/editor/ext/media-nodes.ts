import { mergeAttributes, Node, type NodeConfig } from "@tiptap/core";

/**
 * Media nodes (Task 11). Four ProseMirror node types, two document layouts:
 *   image / video            block-level (standalone figure, optionally floated with text wrapping beside it)
 *   inlineImage / inlineVideo  inline nodes that live inside a paragraph and flow with the text
 * They share one attribute set (mirrors imageAttrsSchema / videoAttrsSchema in schema.ts).
 * Documents only ever store ids + layout — never blob:/data:/http URLs. `pendingId` is an editor-only
 * marker for a node whose upload is in flight; it is never serialised (see lib/editor/ext/media-doc.ts).
 *
 * This file is schema-only (no React) so the server can build the same ProseMirror schema for validation.
 * The client replaces these with `.extend({ addNodeView })` versions (components/admin/editor/media).
 */
export const MEDIA_TYPES = ["image", "video", "inlineImage", "inlineVideo"] as const;
export type MediaTypeName = (typeof MEDIA_TYPES)[number];
export const isMediaType = (name: string): name is MediaTypeName => (MEDIA_TYPES as readonly string[]).includes(name);
export const isBlockMedia = (name: string) => name === "image" || name === "video";
export const isInlineMedia = (name: string) => name === "inlineImage" || name === "inlineVideo";
export const isVideoType = (name: string) => name === "video" || name === "inlineVideo";

/** Attribute defined in `data-attrs` JSON (clipboard round-trip). */
const json = (name: string, fallback: unknown) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    try {
      const all = JSON.parse(el.getAttribute("data-attrs") ?? "{}") as Record<string, unknown>;
      return name in all ? all[name] : fallback;
    } catch {
      return fallback;
    }
  },
  renderHTML: () => ({}),
});

const sharedAttrs = (layout: "block" | "inline") => ({
  mediaId: json("mediaId", null),
  /** editor-only: id of the in-flight upload this node is waiting for (never copied/serialised). */
  pendingId: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
  caption: json("caption", null),
  width: json("width", null),
  widthUnit: json("widthUnit", "%"),
  height: json("height", null),
  ratio: json("ratio", null),
  aspectLocked: json("aspectLocked", true),
  align: json("align", "center"),
  wrap: json("wrap", false),
  layout: { default: layout, parseHTML: () => layout, renderHTML: () => ({}) },
  fit: json("fit", "cover"),
  focal: json("focal", null),
});
const imageAttrs = (layout: "block" | "inline") => ({ ...sharedAttrs(layout), alt: json("alt", "") });
const videoAttrs = (layout: "block" | "inline") => ({ ...sharedAttrs(layout), posterId: json("posterId", null), tracks: json("tracks", []) });

function clipboardAttrs(type: string, attrs: Record<string, unknown>) {
  const { pendingId: _p, ...rest } = attrs;
  void _p;
  const cls = ["doc-media", `doc-media--${(attrs.align as string) ?? "center"}`];
  if (attrs.wrap) cls.push("doc-media--wrap");
  return { "data-type": type, "data-attrs": JSON.stringify(rest), class: cls.join(" ") };
}

const parseRule = (tag: string) => ({
  tag,
  getAttrs: (el: HTMLElement | string) => {
    if (typeof el === "string") return false;
    try {
      const a = JSON.parse(el.getAttribute("data-attrs") ?? "{}") as { mediaId?: unknown };
      return typeof a.mediaId === "string" && a.mediaId ? null : false; // pasted blobs / pending nodes are dropped
    } catch {
      return false;
    }
  },
});

function makeNode(name: MediaTypeName): Node {
  const inline = isInlineMedia(name);
  const video = isVideoType(name);
  const layout = inline ? "inline" : "block";
  const config: NodeConfig = {
    name,
    group: inline ? "inline" : "block",
    inline,
    atom: true,
    draggable: true,
    selectable: true,
    addAttributes() {
      return video ? videoAttrs(layout) : imageAttrs(layout);
    },
    parseHTML() {
      return [parseRule(`${inline ? "span" : "figure"}[data-type="${name}"]`)];
    },
    renderHTML({ node }) {
      const a = node.attrs;
      const src = a.mediaId ? `/media/${a.mediaId}/` : "";
      const child = video
        ? ["video", { src, controls: "true", preload: "metadata", poster: a.posterId ? `/media/${a.posterId}/` : undefined }]
        : ["img", { src, alt: (a.alt as string) ?? "", draggable: "false" }];
      return [inline ? "span" : "figure", mergeAttributes(clipboardAttrs(name, a)), child];
    },
  };
  return Node.create(config);
}

export const ImageNode = makeNode("image");
export const VideoNode = makeNode("video");
export const InlineImageNode = makeNode("inlineImage");
export const InlineVideoNode = makeNode("inlineVideo");
export const staticMediaNodes = () => [ImageNode, VideoNode, InlineImageNode, InlineVideoNode];
