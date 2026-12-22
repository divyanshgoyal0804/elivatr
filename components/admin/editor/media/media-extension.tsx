"use client";

import { Extension, type Editor } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, TextSelection, Selection } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { ImageNode, InlineImageNode, InlineVideoNode, VideoNode } from "@/lib/editor/ext/media-nodes";
import { MediaNodeView } from "./media-node-view";
import { UploadStore, getUploadStore } from "./upload-store";

const withView = <T extends typeof ImageNode>(n: T) =>
  n.extend({
    addNodeView() {
      return ReactNodeViewRenderer(MediaNodeView, {
        as: n.name.startsWith("inline") ? "span" : "figure",
        ignoreMutation: () => true,
      });
    },
  });

export const clientMediaNodes = () => [withView(ImageNode), withView(VideoNode), withView(InlineImageNode), withView(InlineVideoNode)];

/** Returns "image" | "video" for supported-looking files (the server verifies the real bytes). */
const kindOf = (f: File): "image" | "video" | null => (f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : null);

/** Inserts one pending node per file at the current selection and starts the uploads. */
export function insertFiles(editor: Editor, files: File[], at?: number): boolean {
  const usable = files.map((f) => ({ f, k: kindOf(f) })).filter((x): x is { f: File; k: "image" | "video" } => !!x.k);
  if (!usable.length) return false;
  const store: UploadStore = getUploadStore(editor);
  if (at != null) {
    const $p = editor.state.doc.resolve(Math.min(at, editor.state.doc.content.size));
    editor.view.dispatch(editor.state.tr.setSelection($p.parent.isTextblock ? TextSelection.near($p) : Selection.near($p)));
  }
  for (const { f, k } of usable) {
    const id = crypto.randomUUID();
    editor.chain().focus().insertMedia({ kind: k, layout: "block", attrs: { mediaId: null, pendingId: id, alt: "" } }).run();
    store.start(id, f, k);
  }
  return true;
}

const key = new PluginKey("mediaFiles");

/** Per-editor upload store, paste/drop of files, and abort-on-delete. */
export const MediaClient = Extension.create({
  name: "mediaUploads",
  addStorage() {
    return { store: null as UploadStore | null };
  },
  onUpdate() {
    getUploadStore(this.editor).reconcile();
  },
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key,
        props: {
          // Keyboard access: Tab from a selected media moves into its options panel (Escape comes back).
          handleKeyDown: (view, e) => {
            if (e.key !== "Tab" || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return false;
            const sel = view.state.selection;
            if (!(sel instanceof NodeSelection) || !sel.node.type.name.match(/^(inline)?(image|video)$/i)) return false;
            const first = document.querySelector<HTMLElement>("[data-media-toolbar] [data-first]");
            if (!first) return false;
            e.preventDefault();
            first.focus();
            return true;
          },
          handlePaste: (_view, event) => {
            const files = Array.from(event.clipboardData?.files ?? []);
            if (!files.length) return false;
            event.preventDefault();
            return insertFiles(editor, files);
          },
          handleDrop: (view, event) => {
            const files = Array.from((event as DragEvent).dataTransfer?.files ?? []);
            if (!files.length) return false;
            event.preventDefault();
            const at = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY });
            return insertFiles(editor, files, at?.pos);
          },
        },
      }),
    ];
  },
});
