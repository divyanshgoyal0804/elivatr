/**
 * Editor document schema (ProseMirror / Tiptap JSON), versioned.
 * Single module: Task 10/11 extend it here. Pure (no server-only) so the editor client can import it.
 */
import { z } from "zod";
import { COLOR_RE, FONT_KEYS, INDENT_MAX, isSafeHref, isValidFontSize, isValidLineHeight } from "./config";

export const DOC_SCHEMA_VERSION = 1 as const;

/* ---------- shared attrs ---------- */
export const textAlignSchema = z.enum(["left", "center", "right", "justify"]);
const blockAttrsShape = {
  textAlign: textAlignSchema.nullish(),
  indent: z.number().int().min(0).max(INDENT_MAX).nullish(),
  lineHeight: z.string().refine(isValidLineHeight, "lineHeight must be a number between 0.8 and 5").nullish(),
};
export const blockAttrsSchema = z.object(blockAttrsShape);
export type BlockAttrs = z.infer<typeof blockAttrsSchema>;

/* ---------- marks ---------- */
const safeHref = z
  .string()
  .max(2048)
  .transform((h) => h.trim())
  .refine(isSafeHref, "link href must be http(s), mailto, tel, or a relative path (protocol-relative // links are not allowed)");

export const markSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }),
  z.object({ type: z.literal("italic") }),
  z.object({ type: z.literal("underline") }),
  z.object({ type: z.literal("strike") }),
  z.object({
    type: z.literal("link"),
    attrs: z.object({
      href: safeHref,
      target: z.enum(["_blank", "_self"]).nullish(),
      rel: z.string().max(128).nullish(),
    }),
  }),
  z.object({
    type: z.literal("textStyle"),
    attrs: z.object({
      fontFamily: z.enum(FONT_KEYS).nullish(),
      fontSize: z.string().refine(isValidFontSize, "fontSize must be NNpx between 8px and 144px").nullish(),
      color: z.string().regex(COLOR_RE, "color must be hex or rgb()").nullish(),
    }),
  }),
  z.object({ type: z.literal("highlight"), attrs: z.object({ color: z.string().regex(COLOR_RE, "color must be hex or rgb()").nullish() }) }),
]);
export type Mark = z.infer<typeof markSchema>;

/* ---------- media nodes ---------- */
/** Media attrs carry ids and layout only. Free-text fields may never smuggle a blob:/data:/http(s): URL. */
const BAD_URL_RE = /^\s*(blob:|data:|https?:|\/\/)/i;
const plainText = (max: number) => z.string().max(max).refine((v) => !BAD_URL_RE.test(v), "must be plain text, not a URL");
export const MEDIA_MAX_PX = 6000;
const mediaLayout = {
  width: z.number().positive().max(MEDIA_MAX_PX).nullish(),
  widthUnit: z.enum(["px", "%"]).default("%"),
  height: z.number().positive().max(MEDIA_MAX_PX).nullish(),
  /** width / height of a custom (cropped) frame; only used when aspectLocked is false. */
  ratio: z.number().min(0.1).max(10).nullish(),
  aspectLocked: z.boolean().default(true),
  align: z.enum(["left", "center", "right"]).default("center"),
  wrap: z.boolean().default(false),
  layout: z.enum(["inline", "block"]).default("block"),
  fit: z.enum(["cover", "contain"]).default("cover"),
  /** Focal point for fit=cover, 0..1 each. */
  focal: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).nullish(),
  caption: plainText(600).nullish(),
};
const percentRule = (v: { width?: number | null; widthUnit?: string }) => !(v.widthUnit === "%" && typeof v.width === "number" && v.width > 100);
const percentMsg = { message: "width cannot exceed 100%", path: ["width"] };

export const imageAttrsSchema = z
  .object({ mediaId: z.string().uuid(), alt: plainText(600).default(""), ...mediaLayout })
  .refine(percentRule, percentMsg);
export type ImageAttrs = z.infer<typeof imageAttrsSchema>;

export const trackSchema = z.object({
  mediaId: z.string().uuid(),
  label: plainText(120),
  srclang: z.string().regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "srclang must be a language tag").max(16),
  kind: z.enum(["subtitles", "captions", "descriptions", "chapters", "metadata"]).default("captions"),
});
export const videoAttrsSchema = z
  .object({ mediaId: z.string().uuid(), posterId: z.string().uuid().nullish(), ...mediaLayout, tracks: z.array(trackSchema).max(12).default([]) })
  .refine(percentRule, percentMsg);
export type VideoAttrs = z.infer<typeof videoAttrsSchema>;

/* ---------- nodes ---------- */
export interface TextNode { type: "text"; text: string; marks?: Mark[] }
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: Mark[];
}

const textNode: z.ZodType<TextNode> = z.object({
  type: z.literal("text"),
  text: z.string().min(1),
  marks: z.array(markSchema).optional(),
});

const lazyBlock = (): z.ZodType<DocNode> => blockNode;
const inlineImage = z.object({ type: z.literal("inlineImage"), attrs: imageAttrsSchema });
const inlineVideo = z.object({ type: z.literal("inlineVideo"), attrs: videoAttrsSchema });
const inline = z.union([textNode, z.object({ type: z.literal("hardBreak") }), inlineImage, inlineVideo]) as unknown as z.ZodType<DocNode>;
const inlineContent = z.array(inline).optional();
const blocks = z.array(z.lazy(lazyBlock));

const paragraph = z.object({ type: z.literal("paragraph"), attrs: blockAttrsSchema.optional(), content: inlineContent });
const heading = z.object({
  type: z.literal("heading"),
  attrs: z.object({ level: z.number().int().min(1).max(4), ...blockAttrsShape }),
  content: inlineContent,
});
const listItem = z.object({ type: z.literal("listItem"), content: blocks });
const bulletList = z.object({ type: z.literal("bulletList"), content: z.array(listItem).min(1) });
const orderedList = z.object({
  type: z.literal("orderedList"),
  attrs: z.object({ start: z.number().int().min(0).default(1) }).optional(),
  content: z.array(listItem).min(1),
});
const blockquote = z.object({ type: z.literal("blockquote"), content: blocks });
const horizontalRule = z.object({ type: z.literal("horizontalRule") });
const image = z.object({ type: z.literal("image"), attrs: imageAttrsSchema });
const video = z.object({ type: z.literal("video"), attrs: videoAttrsSchema });
const tableCell = z.object({
  type: z.enum(["tableCell", "tableHeader"]),
  attrs: z.object({ colspan: z.number().int().min(1).default(1), rowspan: z.number().int().min(1).default(1) }).optional(),
  content: blocks,
});
const tableRow = z.object({ type: z.literal("tableRow"), content: z.array(tableCell).min(1) });
const table = z.object({ type: z.literal("table"), content: z.array(tableRow).min(1) });

export const blockNode: z.ZodType<DocNode> = z.union([
  paragraph, heading, bulletList, orderedList, blockquote, horizontalRule, image, video, table,
]) as unknown as z.ZodType<DocNode>;

export const docSchema = z.object({
  type: z.literal("doc"),
  content: z.array(blockNode).default([]),
});
export type Doc = { type: "doc"; content: DocNode[] };

/** Stored envelope: draft/revision rows keep docVersion separately; this is for API payloads. */
export const versionedDocSchema = z.object({ schemaVersion: z.literal(DOC_SCHEMA_VERSION), doc: docSchema });

/**
 * Doc migrations. v1 is current: the editor (Task 10) only tightened attribute validation (font keys, px sizes,
 * colours) and no v1 doc used those attributes, so no structural change / version bump was needed.
 * When the structure changes, bump DOC_SCHEMA_VERSION and register `migrations[fromVersion]` here.
 */
const migrations: Record<number, (doc: unknown) => unknown> = {};
export function migrateDoc(doc: unknown, fromVersion: number): unknown {
  let d = doc;
  for (let v = fromVersion; v < DOC_SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (!step) throw new Error(`No migration from doc schema v${v}`);
    d = step(d);
  }
  return d;
}

export function parseDoc(input: unknown): Doc {
  return docSchema.parse(input) as Doc;
}
export function safeParseDoc(input: unknown) {
  return docSchema.safeParse(input);
}
export const emptyDoc = (): Doc => ({ type: "doc", content: [] });

/** All media ids referenced by a doc (for publish-time media visibility). */
export function collectMediaIds(doc: { content?: DocNode[] }): string[] {
  const ids = new Set<string>();
  const walk = (n: DocNode) => {
    const a = n.attrs as Record<string, unknown> | undefined;
    if ((n.type === "image" || n.type === "video" || n.type === "inlineImage" || n.type === "inlineVideo") && a) {
      if (typeof a.mediaId === "string") ids.add(a.mediaId);
      if (typeof a.posterId === "string") ids.add(a.posterId);
      if (Array.isArray(a.tracks)) for (const t of a.tracks) if (t && typeof (t as { mediaId?: unknown }).mediaId === "string") ids.add((t as { mediaId: string }).mediaId);
    }
    n.content?.forEach(walk);
  };
  doc.content?.forEach(walk);
  return [...ids];
}
