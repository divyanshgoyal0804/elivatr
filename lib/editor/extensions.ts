/**
 * THE shared Tiptap extension list. Used by the client editor and, via getSchema(), by the server to
 * validate documents against the very same ProseMirror schema (lib/editor/pm-check.ts).
 * Never import this from a public route: it pulls in @tiptap.
 *
 * Extensions:
 *  nodes   Document, Paragraph, Text, Heading(1–4), BulletList, OrderedList, ListItem, Blockquote,
 *          HardBreak, HorizontalRule, Table/TableRow/TableCell/TableHeader, Image*, Video* (*static; Task 11 adds node views)
 *  marks   Bold, Italic, Underline, Strike, Link, TextStyle(+fontFamily key, fontSize px, color), Highlight(multicolor)
 *  attrs   TextAlign(paragraph, heading), Indent, LineHeight
 *  plugins UndoRedo (history), Placeholder, Dropcursor, Gapcursor
 */
import { Extension, type Extensions } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { isSafeHref } from "./config";
import { ImageNode, VideoNode } from "./ext/media-nodes";
import { FontFamilyKey, FontSizePx, Indent, LineHeight, TextColor, normalizeColor } from "./ext/style-attrs";

const SafeHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el: HTMLElement) => normalizeColor(el.getAttribute("data-color") || el.style.backgroundColor),
        renderHTML: (a: Record<string, unknown>) => {
          const c = normalizeColor(a.color as string);
          return c ? { "data-color": c, style: `background-color: ${c}; color: inherit` } : {};
        },
      },
    };
  },
}).configure({ multicolor: true });

/** Extra shortcuts on top of StarterKit's (Cmd+B/I/U, Cmd+Alt+0–4, Cmd+Shift+7/8/B, Cmd+Z, Cmd+Shift+Z, Cmd+Shift+L/E/R/J). */
const ExtraShortcuts = Extension.create({
  name: "extraShortcuts",
  addKeyboardShortcuts() {
    return { "Mod-Shift-x": () => this.editor.commands.toggleStrike() };
  },
});

export interface ExtensionOptions {
  placeholder?: string;
}

export function createExtensions(opts: ExtensionOptions = {}): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      code: false,
      codeBlock: false,
      trailingNode: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        protocols: ["http", "https", "mailto", "tel"],
        HTMLAttributes: { target: null, rel: null },
        // Same rule as the document schema: no javascript:, data:, or protocol-relative (//) links.
        isAllowedUri: (url) => isSafeHref(url),
      },
    }),
    TextStyle,
    FontFamilyKey,
    FontSizePx,
    TextColor,
    SafeHighlight,
    TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right", "justify"] }),
    Indent,
    ExtraShortcuts,
    LineHeight,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    ImageNode,
    VideoNode,
    Placeholder.configure({ placeholder: opts.placeholder ?? "Start writing…", showOnlyCurrent: false, includeChildren: false, emptyNodeClass: "is-empty", emptyEditorClass: "is-editor-empty" }),
  ];
}
