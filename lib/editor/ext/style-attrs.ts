import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import Color from "@tiptap/extension-text-style/color";
import { COLOR_RE, INDENT_MAX, INDENT_REM, LINE_HEIGHT_MAX, LINE_HEIGHT_MIN, fontCss, fontKeyFromCss, isValidFontSize } from "../config";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontFamilyKey: { setFontFamilyKey: (key: string) => ReturnType; unsetFontFamilyKey: () => ReturnType };
    fontSizePx: { setFontSizePx: (px: number) => ReturnType; unsetFontSizePx: () => ReturnType };
    lineHeight: { setLineHeight: (v: string) => ReturnType; unsetLineHeight: () => ReturnType };
    indent: { indent: () => ReturnType; outdent: () => ReturnType };
  }
}

export function normalizeColor(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = v.trim();
  return COLOR_RE.test(t) ? t : null;
}

/** Colour mark attr (textStyle.color). Only hex / rgb() survive; anything else (named colours, var(), url()) is dropped. */
export const TextColor = Color.extend({
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          color: {
            default: null,
            parseHTML: (el) => normalizeColor((el as HTMLElement).style.color),
            renderHTML: (a) => (normalizeColor(a.color) ? { style: `color: ${a.color}` } : {}),
          },
        },
      },
    ];
  },
});

/** textStyle.fontFamily holds a stable allow-list KEY; CSS comes from config. */
export const FontFamilyKey = Extension.create({
  name: "fontFamilyKey",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el) => fontKeyFromCss((el as HTMLElement).style.fontFamily),
            renderHTML: (a) => {
              const css = fontCss(a.fontFamily);
              return css ? { style: `font-family: ${css}` } : {};
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontFamilyKey: (key) => ({ chain }) => chain().setMark("textStyle", { fontFamily: key }).run(),
      unsetFontFamilyKey: () => ({ chain }) => chain().setMark("textStyle", { fontFamily: null }).removeEmptyTextStyle().run(),
    };
  },
});

/** textStyle.fontSize as "NNpx" (8–144). */
export const FontSizePx = Extension.create({
  name: "fontSizePx",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el) => {
              const v = (el as HTMLElement).style.fontSize;
              return v && isValidFontSize(v) ? v : null;
            },
            renderHTML: (a) => (typeof a.fontSize === "string" && isValidFontSize(a.fontSize) ? { style: `font-size: ${a.fontSize}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSizePx: (px) => ({ chain }) => chain().setMark("textStyle", { fontSize: `${Math.round(px)}px` }).run(),
      unsetFontSizePx: () => ({ chain }) => chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

const BLOCKS = ["paragraph", "heading"];

/** Block attr: unitless line height (1, 1.15, 1.5, 2, 2.5 or typed 0.8–5). */
export const LineHeight = Extension.create({
  name: "lineHeight",
  addGlobalAttributes() {
    return [
      {
        types: BLOCKS,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.lineHeight?.trim();
              if (!raw) return null;
              let n = NaN;
              if (/^\d*\.?\d+$/.test(raw)) n = parseFloat(raw);
              else if (/^\d*\.?\d+%$/.test(raw)) n = Math.round(parseFloat(raw)) / 100;
              return n >= LINE_HEIGHT_MIN && n <= LINE_HEIGHT_MAX ? String(n) : null;
            },
            renderHTML: (a) => (a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const apply = (value: string | null) => ({ chain }: { chain: () => import("@tiptap/core").ChainedCommands }) =>
      chain().updateAttributes("paragraph", { lineHeight: value }).updateAttributes("heading", { lineHeight: value }).run();
    return { setLineHeight: (v) => apply(v), unsetLineHeight: () => apply(null) };
  },
});

/** Block attr: indent level 0–8 (2rem each). Tab / Shift-Tab outside lists and tables; lists keep sink/lift. */
export const Indent = Extension.create({
  name: "indent",
  addStorage() {
    return { released: false };
  },
  addGlobalAttributes() {
    return [
      {
        types: BLOCKS,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => {
              const n = parseInt((el as HTMLElement).getAttribute("data-indent") ?? "0", 10);
              return Number.isFinite(n) ? Math.min(Math.max(n, 0), INDENT_MAX) : 0;
            },
            renderHTML: (a) => (a.indent > 0 ? { "data-indent": String(a.indent), style: `margin-inline-start: ${a.indent * INDENT_REM}rem` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const change = (delta: number) => ({ state, tr, dispatch }: { state: import("@tiptap/pm/state").EditorState; tr: import("@tiptap/pm/state").Transaction; dispatch?: (tr: import("@tiptap/pm/state").Transaction) => void }) => {
      if (state.selection.$from.parent.type.name === "listItem" || this.editor.isActive("listItem")) {
        return delta > 0 ? this.editor.commands.sinkListItem("listItem") : this.editor.commands.liftListItem("listItem");
      }
      let changed = false;
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
        if (!BLOCKS.includes(node.type.name)) return true;
        const cur = (node.attrs.indent as number) ?? 0;
        const next = Math.min(Math.max(cur + delta, 0), INDENT_MAX);
        if (next !== cur) {
          tr.setNodeAttribute(pos, "indent", next);
          changed = true;
        }
        return false;
      });
      if (changed && dispatch) dispatch(tr);
      return changed;
    };
    return { indent: () => change(1), outdent: () => change(-1) };
  },
  addProseMirrorPlugins() {
    // any key other than Tab/Escape re-arms the Tab indent (see Escape below)
    return [
      new Plugin({
        props: {
          handleKeyDown: (_v, e) => {
            if (e.key !== "Tab" && e.key !== "Escape" && e.key !== "Shift") this.storage.released = false;
            return false;
          },
          handleDOMEvents: { blur: () => { this.storage.released = false; return false; } },
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    const inListOrTable = () => this.editor.isActive("listItem") || this.editor.isActive("table");
    return {
      // Escape releases the Tab trap so keyboard users can leave the editor with the next Tab.
      Escape: () => {
        if (typeof document === "undefined" || !document.querySelector(".tb-panel")) this.storage.released = true;
        return false;
      },
      Tab: () => {
        if (this.storage.released) {
          this.storage.released = false;
          return false;
        }
        if (inListOrTable()) return false;
        this.editor.commands.indent();
        return true; // never move focus out of the document on Tab
      },
      "Shift-Tab": () => {
        if (this.storage.released) {
          this.storage.released = false;
          return false;
        }
        if (inListOrTable()) return false;
        this.editor.commands.outdent();
        return true;
      },
    };
  },
});
