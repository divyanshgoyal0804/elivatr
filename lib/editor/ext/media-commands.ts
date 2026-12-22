import { Extension } from "@tiptap/core";
import type { Node as PMNode, NodeType } from "@tiptap/pm/model";
import { Fragment } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { isBlockMedia, isInlineMedia, isMediaType } from "./media-nodes";

/**
 * Editing commands for media nodes — pure ProseMirror, no React, unit-testable with a headless editor.
 *   insertMedia({type, attrs})   block layout: inserts between blocks, SPLITTING the paragraph at the caret when
 *                                mid-sentence; inline layout: inserts at the caret inside the text.
 *   moveMedia("up"|"down")       swaps the selected block media with its neighbouring block.
 *   setMediaLayout("inline"|"block")  converts between the two node kinds, keeping attrs.
 * Plus: a trailing-paragraph guard (you can always type after the last media), Enter / Alt+Arrow keys.
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mediaCommands: {
      insertMedia: (o: { kind: "image" | "video"; layout?: "block" | "inline"; attrs: Record<string, unknown> }) => ReturnType;
      moveMedia: (dir: "up" | "down") => ReturnType;
      setMediaLayout: (layout: "block" | "inline") => ReturnType;
    };
  }
}

const typeName = (kind: "image" | "video", layout: "block" | "inline") =>
  layout === "inline" ? (kind === "image" ? "inlineImage" : "inlineVideo") : kind;

/** Block boundary at/above `pos` where a node of `type` is allowed (climbs out of e.g. a list item's first slot). */
function climbInsert(doc: PMNode, pos: number, type: NodeType, side: "before" | "after"): number {
  let p = pos;
  for (;;) {
    const $p = doc.resolve(p);
    if ($p.parent.canReplaceWith($p.index(), $p.index(), type) || $p.depth === 0) return p;
    p = side === "before" ? $p.before() : $p.after();
  }
}

export function insertBlockMedia(tr: Transaction, node: PMNode): Transaction {
  const sel = tr.selection;
  let at: number;
  if (sel instanceof NodeSelection && isMediaType(sel.node.type.name)) {
    at = sel.to;
    if (isInlineMedia(sel.node.type.name)) {
      // split the paragraph after the selected inline node
      tr.split(sel.to);
      at = sel.to + 1;
    }
  } else if (sel instanceof NodeSelection) {
    at = sel.to;
  } else if (!sel.empty || sel.$from.parent.isTextblock) {
    if (!sel.empty) tr.deleteSelection();
    const $from = tr.selection.$from;
    const parent = $from.parent;
    if (!parent.isTextblock) {
      at = $from.pos;
    } else if (parent.content.size === 0) {
      const start = $from.before();
      const end = $from.after();
      const grand = $from.node($from.depth - 1);
      if (grand.canReplaceWith($from.index($from.depth - 1), $from.indexAfter($from.depth - 1), node.type)) {
        tr.replaceWith(start, end, node);
        return tr.setSelection(NodeSelection.create(tr.doc, start)).scrollIntoView();
      }
      at = climbInsert(tr.doc, end, node.type, "after");
    } else if ($from.parentOffset === 0) {
      at = climbInsert(tr.doc, $from.before(), node.type, "before");
    } else if ($from.parentOffset === parent.content.size) {
      at = climbInsert(tr.doc, $from.after(), node.type, "after");
    } else {
      // drop one boundary space on each side so the second half doesn't start with a visible space
      let pos = $from.pos;
      if (tr.doc.textBetween(pos, pos + 1, "", "") === " ") tr.delete(pos, pos + 1);
      if (pos > $from.start() && tr.doc.textBetween(pos - 1, pos, "", "") === " ") { tr.delete(pos - 1, pos); pos -= 1; }
      tr.split(pos);
      at = pos + 1; // boundary between the two halves
    }
  } else {
    at = sel.from; // gap cursor / other block-boundary selection
  }
  tr.insert(at, node);
  return tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
}

export function insertInlineMedia(tr: Transaction, node: PMNode, state: EditorState): Transaction {
  const sel = tr.selection;
  if (sel instanceof NodeSelection) {
    // wrap in a new paragraph after the selected node
    const para = state.schema.nodes.paragraph!.create(null, Fragment.from(node));
    const at = sel.to;
    tr.insert(at, para);
    return tr.setSelection(NodeSelection.create(tr.doc, at + 1)).scrollIntoView();
  }
  if (!sel.$from.parent.isTextblock) {
    const para = state.schema.nodes.paragraph!.create(null, Fragment.from(node));
    tr.insert(sel.from, para);
    return tr.setSelection(NodeSelection.create(tr.doc, sel.from + 1)).scrollIntoView();
  }
  tr.replaceSelectionWith(node, false);
  const at = tr.selection.from - node.nodeSize;
  return tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
}

export function moveBlockMedia(tr: Transaction, dir: "up" | "down"): boolean {
  const sel = tr.selection;
  if (!(sel instanceof NodeSelection) || !isBlockMedia(sel.node.type.name)) return false;
  const $from = sel.$from;
  const index = $from.index();
  const parent = $from.parent;
  const node = sel.node;
  if (dir === "up") {
    if (index === 0) return false;
    const prev = parent.child(index - 1);
    const from = sel.from;
    tr.delete(from, sel.to);
    const at = from - prev.nodeSize;
    tr.insert(at, node);
    tr.setSelection(NodeSelection.create(tr.doc, at));
  } else {
    if (index >= parent.childCount - 1) return false;
    const next = parent.child(index + 1);
    const from = sel.from;
    tr.delete(from, sel.to);
    const at = from + next.nodeSize;
    tr.insert(at, node);
    tr.setSelection(NodeSelection.create(tr.doc, at));
  }
  tr.scrollIntoView();
  return true;
}

export function convertLayout(tr: Transaction, state: EditorState, layout: "block" | "inline"): boolean {
  const sel = tr.selection;
  if (!(sel instanceof NodeSelection) || !isMediaType(sel.node.type.name)) return false;
  const cur = sel.node;
  const wantsInline = layout === "inline";
  if (wantsInline === isInlineMedia(cur.type.name)) return false;
  const video = cur.type.name === "video" || cur.type.name === "inlineVideo";
  const newType = state.schema.nodes[typeName(video ? "video" : "image", layout)]!;
  const node = newType.create({ ...cur.attrs, layout, ...(wantsInline ? { caption: null } : {}) });
  if (wantsInline) {
    const $from = sel.$from;
    const index = $from.index();
    const prev = index > 0 ? $from.parent.child(index - 1) : null;
    tr.delete(sel.from, sel.to);
    if (prev && prev.type.name === "paragraph") {
      const at = sel.from - 1; // end of previous paragraph content
      tr.insert(at, node);
      tr.setSelection(NodeSelection.create(tr.doc, at));
    } else {
      const para = state.schema.nodes.paragraph!.create(null, Fragment.from(node));
      tr.insert(sel.from, para);
      tr.setSelection(NodeSelection.create(tr.doc, sel.from + 1));
    }
  } else {
    const pos = sel.from;
    tr.delete(pos, sel.to);
    const $pos = tr.doc.resolve(Math.min(pos, tr.doc.content.size));
    const probe = tr.setSelection(TextSelection.near($pos));
    // after deleting, selection sits where the inline node was; place the block at that caret
    insertBlockMedia(probe, node);
  }
  tr.scrollIntoView();
  return true;
}

const trailingKey = new PluginKey("mediaTrailingParagraph");

export const MediaCommands = Extension.create({
  name: "mediaCommands",
  addCommands() {
    return {
      insertMedia:
        ({ kind, layout = "block", attrs }) =>
        ({ state, tr, dispatch }) => {
          const type = state.schema.nodes[typeName(kind, layout)];
          if (!type) return false;
          const node = type.create({ ...attrs, layout });
          if (dispatch) {
            if (layout === "inline") insertInlineMedia(tr, node, state);
            else insertBlockMedia(tr, node);
          }
          return true;
        },
      moveMedia:
        (dir) =>
        ({ tr, dispatch }) => {
          if (!(tr.selection instanceof NodeSelection) || !isBlockMedia(tr.selection.node.type.name)) return false;
          if (!dispatch) return true;
          return moveBlockMedia(tr, dir);
        },
      setMediaLayout:
        (layout) =>
        ({ tr, state, dispatch }) => {
          if (!dispatch) return true;
          return convertLayout(tr, state, layout);
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      "Alt-ArrowUp": () => this.editor.commands.moveMedia("up"),
      "Alt-ArrowDown": () => this.editor.commands.moveMedia("down"),
      Enter: ({ editor }) => {
        const sel = editor.state.selection;
        if (!(sel instanceof NodeSelection) || !isBlockMedia(sel.node.type.name)) return false;
        const para = editor.schema.nodes.paragraph!.create();
        const tr = editor.state.tr.insert(sel.to, para);
        tr.setSelection(TextSelection.create(tr.doc, sel.to + 1)).scrollIntoView();
        editor.view.dispatch(tr);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      // Always keep a paragraph after a trailing block media so the author can type below it.
      new Plugin({
        key: trailingKey,
        appendTransaction: (_trs, _old, state) => {
          const last = state.doc.lastChild;
          if (!last || !isBlockMedia(last.type.name)) return null;
          return state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph!.create());
        },
      }),
    ];
  },
});

