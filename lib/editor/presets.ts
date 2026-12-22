/**
 * Text style presets (toolbar "Style" dropdown). Each preset = block type + (optionally) one mark.
 *
 *  Title        → heading level 1, explicit font size cleared
 *  Heading      → heading level 2
 *  Subheading   → heading level 3
 *  Minor heading→ heading level 4
 *  Body         → paragraph, explicit font size cleared
 *  Small        → paragraph + font size 14px on the block's text
 *  Quote        → blockquote wrapping paragraph(s)
 *
 * Applying a preset to a selection spanning several blocks applies it to every block touched.
 * Other character formatting (bold, colour…) is preserved; only the font size is reset by size-defining presets.
 */
import type { Editor } from "@tiptap/core";
import type { PresetId } from "./config";

export const SMALL_SIZE_PX = 14;

export interface Preset {
  id: PresetId;
  label: string;
  /** CSS for the menu preview. */
  previewStyle: Record<string, string | number>;
  shortcut?: string;
}

export const PRESETS: Preset[] = [
  { id: "title", label: "Title", previewStyle: { fontSize: "1.6rem", fontWeight: 700, fontFamily: "var(--font-bricolage)" }, shortcut: "Ctrl+Alt+1" },
  { id: "heading", label: "Heading", previewStyle: { fontSize: "1.3rem", fontWeight: 700, fontFamily: "var(--font-bricolage)" }, shortcut: "Ctrl+Alt+2" },
  { id: "subheading", label: "Subheading", previewStyle: { fontSize: "1.1rem", fontWeight: 700, fontFamily: "var(--font-bricolage)" }, shortcut: "Ctrl+Alt+3" },
  { id: "minor", label: "Minor heading", previewStyle: { fontSize: "1rem", fontWeight: 700, fontFamily: "var(--font-bricolage)" }, shortcut: "Ctrl+Alt+4" },
  { id: "body", label: "Body", previewStyle: {}, shortcut: "Ctrl+Alt+0" },
  { id: "small", label: "Small", previewStyle: { fontSize: "0.85rem" } },
  { id: "quote", label: "Quote", previewStyle: { fontStyle: "italic", borderLeft: "2px solid currentColor", paddingLeft: 8 } },
];

const HEADING_LEVEL: Partial<Record<PresetId, 1 | 2 | 3 | 4>> = { title: 1, heading: 2, subheading: 3, minor: 4 };

/** Sets (px) or clears (null) the font size on all text of the blocks touched by the selection, keeping the selection. */
export function setBlockFontSize(editor: Editor, px: number | null) {
  return editor.chain().command(({ tr, state }) => {
    const markType = state.schema.marks.textStyle;
    if (!markType) return false;
    const { $from, $to } = state.selection;
    const from = $from.start();
    const to = $to.end();
    tr.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isText) return true;
      const s = Math.max(pos, from);
      const e = Math.min(pos + node.nodeSize, to);
      const old = node.marks.find((m) => m.type === markType);
      const attrs: Record<string, unknown> = { ...(old?.attrs ?? {}), fontSize: px ? `${px}px` : null };
      tr.removeMark(s, e, markType);
      if (attrs.fontFamily || attrs.fontSize || attrs.color) tr.addMark(s, e, markType.create(attrs));
      return false;
    });
    return true;
  });
}

export function applyPreset(editor: Editor, id: PresetId) {
  const inQuote = editor.isActive("blockquote");
  if (id === "quote") {
    editor.chain().focus().toggleBlockquote().run();
    return;
  }
  let chain = editor.chain().focus();
  if (inQuote) chain = chain.lift("blockquote");
  const level = HEADING_LEVEL[id];
  chain = level ? chain.setHeading({ level }) : chain.setParagraph();
  chain.run();
  setBlockFontSize(editor, id === "small" ? SMALL_SIZE_PX : null).run();
}

export function activePreset(editor: Editor): PresetId {
  if (editor.isActive("blockquote")) return "quote";
  for (const [id, level] of Object.entries(HEADING_LEVEL)) if (editor.isActive("heading", { level })) return id as PresetId;
  const { $from, $to } = editor.state.selection;
  let small = true;
  let any = false;
  editor.state.doc.nodesBetween($from.start(), $to.end(), (n) => {
    if (n.isText) {
      any = true;
      const ts = n.marks.find((m) => m.type.name === "textStyle");
      if (ts?.attrs.fontSize !== `${SMALL_SIZE_PX}px`) small = false;
    }
  });
  return any && small ? "small" : "body";
}

/** Word-style "clear formatting": removes character formats and block alignment/indent/line spacing (keeps links, lists, headings). */
export function clearFormatting(editor: Editor) {
  editor
    .chain()
    .focus()
    .unsetBold()
    .unsetItalic()
    .unsetUnderline()
    .unsetStrike()
    .unsetHighlight()
    .unsetColor()
    .unsetFontFamilyKey()
    .unsetFontSizePx()
    .command(({ tr, state }) => {
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
        if (node.type.name === "paragraph" || node.type.name === "heading") {
          for (const k of ["textAlign", "indent", "lineHeight"]) {
            const empty = k === "indent" ? 0 : null;
            if (node.attrs[k] !== empty) tr.setNodeAttribute(pos, k, empty);
          }
        }
      });
      return true;
    })
    .run();
  // strip any remaining empty textStyle marks over the selection
  editor.chain().focus().removeEmptyTextStyle().run();
}
