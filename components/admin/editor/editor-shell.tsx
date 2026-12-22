"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createExtensions } from "@/lib/editor/extensions";
import { serializeDoc } from "@/lib/editor/ext/media-doc";
import { cleanPastedHtml } from "@/lib/editor/paste";
import "@/styles/editor.css";
import { MediaClient, clientMediaNodes } from "./media/media-extension";
import { getUploadStore } from "./media/upload-store";
import type { Editor } from "@tiptap/core";
import { IconBack, IconClose, IconSettings } from "./icons";
import { Toolbar } from "./toolbar";
import type { EditorPost, SaveState } from "./types";
import { useDraftSave } from "./use-draft-save";

const STATE_LABEL: Record<SaveState, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
  offline: "Offline — retrying",
  failed: "Save failed",
};

/** Number of media uploads still in flight or failed (nodes without a stored media id). */
function usePendingUploads(editor: Editor | null) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const store = getUploadStore(editor);
    const sync = () => setN(store.count());
    sync();
    return store.subscribe(sync);
  }, [editor]);
  useEffect(() => {
    if (!n) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [n]);
  return n;
}

export function EditorShell({ post }: { post: EditorPost }) {
  const [title, setTitle] = useState(post.title);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const titleValue = useRef(post.title);
  const [linkOpen, setLinkOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const saveRef = useRef<{ markDirty: () => void; save: () => Promise<boolean> } | null>(null);

  const editor = useEditor({
    extensions: createExtensions({ placeholder: "Start writing…", mediaNodes: [...clientMediaNodes(), MediaClient] }),
    content: post.doc,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "doc doc-editor", role: "textbox", "aria-multiline": "true", "aria-label": "Article body", spellcheck: "true" },
      // copy/paste of media WITHIN the editor carries ProseMirror's slice marker and must keep its figures
      transformPastedHTML: (html) => (html.includes("data-pm-slice") ? html : cleanPastedHtml(html)),
      handleKeyDown: (view, e) => {
        // ArrowUp / Backspace at the very start of the body returns to the title
        if (view.state.selection.empty && view.state.selection.$from.pos === 1 && (e.key === "ArrowUp" || (e.key === "Backspace" && view.state.doc.childCount === 1 && view.state.doc.textContent === ""))) {
          if (e.key === "ArrowUp") { e.preventDefault(); const t = titleRef.current; t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); return true; }
        }
        return false;
      },
    },
    onUpdate: () => saveRef.current?.markDirty(),
  });

  const { state, message, save, markDirty } = useDraftSave({
    id: post.id,
    initialRevision: post.draftRevision,
    getPayload: () => ({ title: titleValue.current, doc: editor ? serializeDoc(editor.getJSON() as { type: string }) : post.doc }),
  });
  saveRef.current = { markDirty, save };
  const pendingUploads = usePendingUploads(editor);

  // auto-size the title textarea
  const fit = useCallback(() => {
    const t = titleRef.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, []);
  useLayoutEffect(fit, [title, fit, editor]);
  useEffect(() => {
    const onResize = () => fit();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [fit]);

  // new post: caret in the title
  useEffect(() => {
    if (post.isNew) titleRef.current?.focus();
  }, [post.isNew, editor]);

  // global shortcuts: Cmd/Ctrl+S saves, Cmd/Ctrl+K opens the link dialog (when writing in the body)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() === "s") { e.preventDefault(); void save(); }
      else if (e.key.toLowerCase() === "k" && editor?.isFocused) { e.preventDefault(); setLinkOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, editor]);

  if (!editor) return <div role="status" className="px-gutter py-section-sm text-small">Opening editor…</div>;

  return (
    <div className="ed-root">
      <header className="ed-header">
        <Link href="/admin/posts/" className="ed-back" aria-label="Back to posts">
          <IconBack />
          <span>Posts</span>
        </Link>
        <p role="status" aria-live="polite" className="ed-state" data-state={state} title={message ?? undefined}>
          <span className="ed-state__dot" aria-hidden="true" />
          <span data-testid="save-state">{STATE_LABEL[state]}</span>
        </p>
        {pendingUploads > 0 ? (
          <p className="ed-uploads" role="status" data-testid="pending-uploads" data-count={pendingUploads}>
            {pendingUploads} upload{pendingUploads === 1 ? "" : "s"} pending
          </p>
        ) : null}
        <div className="ed-actions">
          <button type="button" className="ed-btn ed-btn--icon" aria-expanded={settingsOpen} aria-controls="settings-panel" onClick={() => setSettingsOpen((v) => !v)}>
            <IconSettings />
            <span>Settings</span>
          </button>
          <button type="button" className="ed-btn" onClick={() => void save()} disabled={state === "saving"} title="Save (Ctrl/⌘+S)">Save</button>
          <button type="button" className="ed-btn" aria-disabled="true" title="Preview is not available yet">Preview</button>
          <button type="button" className="ed-btn ed-btn--primary" aria-disabled="true" title="Publishing is not available yet">Publish</button>
        </div>
      </header>

      <Toolbar editor={editor} linkOpen={linkOpen} setLinkOpen={setLinkOpen} />

      <div className="ed-body">
        <main id="main" className="ed-paper">
          <label htmlFor="post-title" className="sr-only">Title</label>
          <textarea
            id="post-title"
            ref={titleRef}
            className="ed-title"
            rows={1}
            value={title}
            placeholder="Title"
            maxLength={300}
            spellCheck
            onChange={(e) => {
              const v = e.target.value.replace(/\s*\n\s*/g, " ");
              titleValue.current = v;
              setTitle(v);
              markDirty();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || (e.key === "ArrowDown" && e.currentTarget.selectionStart === e.currentTarget.value.length)) {
                e.preventDefault();
                editor.chain().focus("start").run();
              }
            }}
          />
          <EditorContent editor={editor} />
        </main>
        {settingsOpen ? (
          <aside id="settings-panel" className="ed-settings" aria-label="Post settings">
            <div className="ed-settings__head">
              <h2>Post settings</h2>
              <button type="button" className="ed-btn ed-btn--icon" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><IconClose /></button>
            </div>
            <p className="ed-settings__empty">Cover image, category, author, date, excerpt, URL and search settings will appear here.</p>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
