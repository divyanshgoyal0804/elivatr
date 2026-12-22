import { mergeAttributes, Node } from "@tiptap/core";

/**
 * Minimal `image` / `video` nodes (Task 10): they exist so documents containing media (imported posts,
 * Task 11 inserts) load and save losslessly, and render a simple static preview. Task 11 replaces
 * `renderHTML`-only behaviour with React node views (addNodeView) and the insert/size/caption UI.
 * Attribute names/defaults mirror imageAttrsSchema / videoAttrsSchema in schema.ts.
 */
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

const layoutAttrs = () => ({
  mediaId: json("mediaId", null),
  caption: json("caption", null),
  width: json("width", null),
  widthUnit: json("widthUnit", "%"),
  height: json("height", null),
  align: json("align", "center"),
  wrap: json("wrap", false),
  layout: json("layout", "block"),
  fit: json("fit", "cover"),
});

const figureAttrs = (type: string, node: { attrs: Record<string, unknown> }, extra: Record<string, unknown>) => {
  const a = node.attrs;
  const cls = ["doc-media", `doc-media--${(a.align as string) ?? "center"}`];
  if (a.wrap) cls.push("doc-media--wrap");
  return mergeAttributes(extra, {
    "data-type": type,
    "data-attrs": JSON.stringify(a),
    class: cls.join(" "),
    ...(typeof a.width === "number" ? { style: `width: ${a.width}${a.widthUnit === "px" ? "px" : "%"}` } : {}),
  });
};

export const ImageNode = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      ...layoutAttrs(),
      alt: json("alt", ""),
      aspectLocked: json("aspectLocked", true),
      crop: json("crop", null),
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="image"]' }];
  },
  renderHTML({ node }) {
    const a = node.attrs;
    return ["figure", figureAttrs("image", node, {}), ["img", { src: a.mediaId ? `/media/${a.mediaId}/` : "", alt: (a.alt as string) ?? "", draggable: "false" }]];
  },
});

export const VideoNode = Node.create({
  name: "video",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { ...layoutAttrs(), posterId: json("posterId", null), tracks: json("tracks", []) };
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="video"]' }];
  },
  renderHTML({ node }) {
    const a = node.attrs;
    return ["figure", figureAttrs("video", node, {}), ["video", { src: a.mediaId ? `/media/${a.mediaId}/` : "", controls: "true", preload: "metadata", poster: a.posterId ? `/media/${a.posterId}/` : "" }]];
  },
});
