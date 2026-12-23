"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clearMirror, readMirror, sameContent, writeBackup, type MirrorData } from "@/lib/editor/local-mirror";
import { createExtensions } from "@/lib/editor/extensions";
import { serializeDoc } from "@/lib/editor/ext/media-doc";
import { cleanPastedHtml } from "@/lib/editor/paste";
import { deriveExcerpt } from "@/lib/posts/derive";
import type { DraftDto, PostSettings, SettingsErrors } from "@/lib/posts/settings-types";
import "@/styles/editor.css";
import { MediaClient, clientMediaNodes } from "./media/media-extension";
import { getUploadStore } from "./media/upload-store";
import type { Editor } from "@tiptap/core";
import { IconBack, IconClose, IconSettings } from "./icons";
import { RevisionsPanel } from "./revisions-panel";
import { SettingsPanel } from "./settings-panel";
import { Toolbar } from "./toolbar";
import type { EditorPost, SaveState } from "./types";
import { useDraftSave } from "./use-draft-save";

const STATE_LABEL: Record<SaveState, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
  offline: "Offline — retrying",
  failed: "Save failed",
  conflict: "Conflict — choose how to continue",
  signedout: "Signed out — not saved yet",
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

type Panel = "settings" | "revisions" | null;

async function postAction(id: string, action: string, body: object = {}) {
  const r = await fetch(`/api/admin/posts/${id}/${action}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  const data = (await r.json().catch(() => null)) as { status?: string; slug?: string; error?: { message?: string } } | null;
  return { ok: r.ok, status: r.status, data };
}

export function EditorShell({ post }: { post: EditorPost }) {
  const [title, setTitle] = useState(post.title);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const titleValue = useRef(post.title);
  const [linkOpen, setLinkOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [settings, setSettingsState] = useState<PostSettings>(post.settings);
  const settingsRef = useRef(post.settings);
  const [settingsErrors, setSettingsErrors] = useState<SettingsErrors>({});
  const [status, setStatus] = useState(post.status);
  const [slug, setSlug] = useState(post.slug);
  const [unpublished, setUnpublished] = useState(post.hasUnpublishedChanges);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string; href?: string } | null>(null);
  const [busy, setBusy] = useState<null | "publish" | "unpublish" | "trash">(null);
  const [localCopy, setLocalCopy] = useState<MirrorData | null>(null);
  const [derivedExcerpt, setDerivedExcerpt] = useState("");
  const [revKey, setRevKey] = useState(0);
  const [editorFocused, setEditorFocused] = useState(false);
  const [copied, setCopied] = useState(false);
  const saveRef = useRef<{ markDirty: () => void; flushNow: () => Promise<boolean> } | null>(null);
  const excerptTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  // Enter / ArrowDown in the title moves to the body. If the Tiptap view is not mounted yet the move is queued and any printable keys
  // typed meanwhile are buffered, then replayed into the body once it mounts (nothing lands in the title, nothing is lost).
  const bodyFocus = useRef<{ buffer: string } | null>(null);
  // Tiptap's own focus() hands the DOM focus to a requestAnimationFrame, so keys typed in that gap still hit the title and are lost
  // from the body. Set the selection through it, then move DOM focus synchronously.
  const focusBodyStart = useCallback((ed: Editor) => {
    ed.chain().focus("start", { scrollIntoView: false }).run();
    ed.view.focus();
  }, []);
  const flushBodyFocus = useCallback((ed: Editor) => {
    const q = bodyFocus.current;
    if (!q || ed.isDestroyed || !ed.isInitialized) return;
    bodyFocus.current = null;
    focusBodyStart(ed);
    if (q.buffer) ed.commands.insertContent(q.buffer);
  }, [focusBodyStart]);
  const editor = useEditor({
    extensions: createExtensions({ placeholder: "Start writing…", mediaNodes: [...clientMediaNodes(), MediaClient] }),
    content: post.doc,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "doc doc-editor", role: "textbox", "aria-multiline": "true", "aria-label": "Article body", spellcheck: "true", "aria-describedby": "tab-hint" },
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
    onUpdate: ({ editor: ed }) => {
      saveRef.current?.markDirty();
      if (statusRef.current === "published") setUnpublished(true);
      if (excerptTimer.current) clearTimeout(excerptTimer.current);
      excerptTimer.current = setTimeout(() => setDerivedExcerpt(deriveExcerpt(ed.getJSON())), 400);
    },
    onCreate: ({ editor: ed }) => flushBodyFocus(ed),
    onFocus: () => setEditorFocused(true),
    onBlur: () => { setEditorFocused(false); void saveRef.current?.flushNow(); },
  });

  const { state, message, save, flushNow, markDirty, keepMine, adopt, getRevision } = useDraftSave({
    id: post.id,
    initialRevision: post.draftRevision,
    getPayload: () => ({ title: titleValue.current, doc: editor ? serializeDoc(editor.getJSON() as { type: string }) : post.doc, settings: settingsRef.current }),
    onFieldErrors: setSettingsErrors,
    onSaved: (manual) => { if (manual) setRevKey((k) => k + 1); },
  });
  saveRef.current = { markDirty, flushNow };
  const pendingUploads = usePendingUploads(editor);

  useEffect(() => { if (editor) setDerivedExcerpt(deriveExcerpt(editor.getJSON())); }, [editor]);

  // a browser copy newer than the server draft (crash, expired session, offline) → offer to restore it
  useEffect(() => {
    if (!editor) return;
    const local = readMirror(post.id);
    if (!local) return;
    if (local.at <= Date.parse(post.draftUpdatedAt) || sameContent(local, { title: post.title, doc: post.doc, settings: post.settings })) { clearMirror(post.id); return; }
    writeBackup(post.id, local);
    setLocalCopy(local);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  function applyLocalCopy(c: MirrorData) {
    if (!editor) return;
    editor.commands.setContent(c.doc as never, { emitUpdate: false });
    titleValue.current = c.title;
    setTitle(c.title);
    settingsRef.current = c.settings;
    setSettingsState(c.settings);
    markDirty();
    setLocalCopy(null);
  }

  const updateSettings = useCallback((patch: Partial<PostSettings>) => {
    settingsRef.current = { ...settingsRef.current, ...patch };
    setSettingsState(settingsRef.current);
    if (statusRef.current === "published") setUnpublished(true);
    markDirty();
  }, [markDirty]);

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

  // global shortcuts: Cmd/Ctrl+S saves (manual revision), Cmd/Ctrl+K opens the link dialog (when writing in the body)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() === "s") { e.preventDefault(); void save(); }
      else if (e.key.toLowerCase() === "k" && editor?.isFocused) { e.preventDefault(); setLinkOpen(true); }
    };
    // Capture phase: the media caption / alt-text inputs stop keydown propagation, which would otherwise swallow Cmd/Ctrl+S
    // while the caret is in one of them (the shortcut then silently did nothing).
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [save, editor]);

  async function loadLatest() {
    if (!editor) return;
    const r = await fetch(`/api/admin/posts/${post.id}/draft/`, { credentials: "same-origin" });
    if (!r.ok) { setNotice({ kind: "error", text: "Could not load the latest version. Your text is still here." }); return; }
    const d = (await r.json()) as DraftDto;
    writeBackup(post.id, { base: 0, at: Date.now(), title: titleValue.current, doc: serializeDoc(editor.getJSON() as { type: string }), settings: settingsRef.current });
    editor.commands.setContent(d.doc as never, { emitUpdate: false });
    titleValue.current = d.title;
    setTitle(d.title);
    settingsRef.current = d.settings;
    setSettingsState(d.settings);
    setStatus(d.status);
    setUnpublished(d.hasUnpublishedChanges);
    adopt(d.draftRevision);
  }

  async function copyMine() {
    if (!editor) return;
    const text = `${titleValue.current}\n\n${editor.getText({ blockSeparator: "\n\n" })}`;
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setNotice({ kind: "error", text: "Your browser blocked copying. Select the text in the editor and copy it manually." }); }
  }

  async function publish() {
    if (!editor || busy || pendingUploads > 0 || state === "saving") return;
    setBusy("publish");
    setNotice(null);
    try {
      if (!(await flushNow())) { setNotice({ kind: "error", text: "Could not save your latest changes, so nothing was published." }); return; }
      const rev = getRevision();
      const res = await postAction(post.id, "publish", { baseRevision: rev });
      if (!res.ok) { setNotice({ kind: "error", text: res.data?.error?.message ?? "Publishing failed." }); return; }
      const wasLive = statusRef.current === "published";
      setStatus("published");
      setUnpublished(false);
      setSlug(res.data?.slug ?? slug);
      setNotice({ kind: "ok", text: wasLive ? "Updated. The live article now shows this version." : "Published.", href: `/${res.data?.slug ?? slug}/` });
      setRevKey((k) => k + 1);
      const d = await fetch(`/api/admin/posts/${post.id}/draft/`, { credentials: "same-origin" }).then((r) => (r.ok ? (r.json() as Promise<DraftDto>) : null)).catch(() => null);
      if (d) { settingsRef.current = { ...settingsRef.current, slug: d.settings.slug, publishedAt: d.settings.publishedAt, excerpt: settingsRef.current.excerpt || d.settings.excerpt }; setSettingsState(settingsRef.current); }
    } finally {
      setBusy(null);
    }
  }

  async function unpublish() {
    if (busy) return;
    if (!(await flushNow())) return;
    setBusy("unpublish");
    const res = await postAction(post.id, "unpublish");
    setBusy(null);
    if (!res.ok) { setNotice({ kind: "error", text: res.data?.error?.message ?? "Could not unpublish." }); return; }
    setStatus("draft");
    setUnpublished(false);
    setNotice({ kind: "ok", text: "Unpublished. The article is no longer public; your draft is kept." });
    setRevKey((k) => k + 1);
  }

  async function trash() {
    if (busy) return;
    setBusy("trash");
    await flushNow();
    const res = await postAction(post.id, "trash");
    if (!res.ok) { setBusy(null); setNotice({ kind: "error", text: res.data?.error?.message ?? "Could not move to trash." }); return; }
    window.location.assign("/admin/posts/?status=trash");
  }

  async function openPreview() {
    const w = window.open("", "_blank");
    const ok = await flushNow();
    if (!ok) { w?.close(); setNotice({ kind: "error", text: "Preview needs your latest changes saved first, and the save did not go through." }); return; }
    const url = `/admin/posts/${post.id}/preview/`;
    if (w) w.location.href = url; else window.open(url, "_blank");
  }

  async function restoreRevision(rid: string) {
    if (!(await flushNow())) { setNotice({ kind: "error", text: "Save your current changes before restoring a revision." }); return; }
    const r = await fetch(`/api/admin/posts/${post.id}/revisions/${rid}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", credentials: "same-origin" });
    if (!r.ok) { setNotice({ kind: "error", text: "Could not restore that revision." }); return; }
    clearMirror(post.id);
    window.location.reload();
  }

  if (!editor) return <div role="status" className="px-gutter py-section-sm text-small">Opening editor…</div>;

  const live = status === "published";
  const publishLabel = live ? "Update" : "Publish";
  const publishBlocked = pendingUploads > 0 || state === "saving" || busy !== null || state === "conflict";
  const publishTitle = pendingUploads > 0 ? `${pendingUploads} upload${pendingUploads === 1 ? "" : "s"} still in progress — wait for ${pendingUploads === 1 ? "it" : "them"} to finish` : state === "saving" ? "Saving…" : state === "conflict" ? "Resolve the conflict first" : live ? "Make the live article match this draft" : "Publish this article";
  const pillText = status === "trashed" ? "In trash" : live ? (unpublished ? "Published · has unpublished changes" : "Published") : "Draft";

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
        <p className="ed-pill" data-testid="post-status" data-status={status} data-unpublished={unpublished ? "1" : "0"}>{pillText}</p>
        {pendingUploads > 0 ? (
          <p className="ed-uploads" role="status" data-testid="pending-uploads" data-count={pendingUploads}>
            {pendingUploads} upload{pendingUploads === 1 ? "" : "s"} pending
          </p>
        ) : null}
        <div className="ed-actions">
          <button type="button" className="ed-btn ed-btn--icon" aria-expanded={panel === "settings"} aria-controls="settings-panel" onClick={() => setPanel((p) => (p === "settings" ? null : "settings"))}>
            <IconSettings />
            <span>Settings</span>
          </button>
          <button type="button" className="ed-btn" aria-expanded={panel === "revisions"} aria-controls="settings-panel" onClick={() => setPanel((p) => (p === "revisions" ? null : "revisions"))}>History</button>
          <button type="button" className="ed-btn" onClick={() => void save()} disabled={state === "saving"} title="Save (Ctrl/⌘+S)">Save</button>
          <button type="button" className="ed-btn" onClick={() => void openPreview()} title="Preview the draft in a new tab">Preview</button>
          {live ? <a className="ed-btn" href={`/${slug}/`} target="_blank" rel="noreferrer">View live</a> : null}
          <button type="button" className="ed-btn ed-btn--primary" aria-disabled={publishBlocked} data-testid="publish-btn" title={publishTitle} onClick={() => { if (!publishBlocked) void publish(); }}>
            {busy === "publish" ? "Publishing…" : publishLabel}
          </button>
        </div>
      </header>

      {state === "signedout" ? (
        <div className="ed-banner ed-banner--warn" role="alert" data-testid="signedout-banner">
          <p>Your session has expired. Your text is safe in this browser and will save automatically once you sign in again.</p>
          <a className="ed-btn" href="/admin/login/" target="_blank" rel="noreferrer">Sign in again</a>
        </div>
      ) : null}
      {localCopy ? (
        <div className="ed-banner" role="alert" data-testid="local-copy-banner">
          <p>We found changes from this browser, saved {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(localCopy.at))}, that never reached the server{localCopy.base < post.draftRevision ? " (the server copy has also changed since)" : ""}.</p>
          <button type="button" className="ed-btn ed-btn--primary" onClick={() => applyLocalCopy(localCopy)}>Restore my changes</button>
          <button type="button" className="ed-btn" onClick={() => { clearMirror(post.id); setLocalCopy(null); }}>Discard</button>
        </div>
      ) : null}
      {notice ? (
        <div className={`ed-banner ${notice.kind === "error" ? "ed-banner--warn" : "ed-banner--ok"}`} role={notice.kind === "error" ? "alert" : "status"} data-testid="notice">
          <p>{notice.text}</p>
          {notice.href ? <a className="ed-btn" href={notice.href} target="_blank" rel="noreferrer">View live</a> : null}
          <button type="button" className="ed-btn ed-btn--icon" aria-label="Dismiss" onClick={() => setNotice(null)}><IconClose /></button>
        </div>
      ) : null}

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
              if (statusRef.current === "published") setUnpublished(true);
              markDirty();
            }}
            onBlur={() => void flushNow()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || (e.key === "ArrowDown" && e.currentTarget.selectionStart === e.currentTarget.value.length)) {
                e.preventDefault();
                if (editor.isInitialized && editor.view?.dom?.isConnected) focusBodyStart(editor);
                else {
                  bodyFocus.current = { buffer: "" };
                  requestAnimationFrame(() => flushBodyFocus(editor)); // fallback if onCreate already fired
                }
              } else if (bodyFocus.current && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
                e.preventDefault();
                bodyFocus.current.buffer += e.key;
              }
            }}
          />
          <EditorContent editor={editor} />
          <p id="tab-hint" className="ed-tabhint" data-visible={editorFocused ? "1" : "0"} data-testid="tab-hint">
            Tab indents here. Press <kbd>Esc</kbd>, then <kbd>Tab</kbd>, to leave the editor.
          </p>
        </main>
        {panel ? (
          <aside id="settings-panel" className="ed-settings" aria-label={panel === "settings" ? "Post settings" : "Revision history"}>
            <div className="ed-settings__head">
              <h2>{panel === "settings" ? "Post settings" : "History"}</h2>
              <button type="button" className="ed-btn ed-btn--icon" aria-label="Close panel" onClick={() => setPanel(null)}><IconClose /></button>
            </div>
            <div className="ed-tabs" role="tablist" aria-label="Side panel">
              <button type="button" role="tab" aria-selected={panel === "settings"} onClick={() => setPanel("settings")}>Settings</button>
              <button type="button" role="tab" aria-selected={panel === "revisions"} onClick={() => setPanel("revisions")}>Revisions</button>
            </div>
            {panel === "settings" ? (
              <>
                <SettingsPanel settings={settings} errors={settingsErrors} onChange={updateSettings} title={title} derivedExcerpt={derivedExcerpt} adminName={post.adminName} status={status} isLive={live} />
                <div className="sp-danger">
                  <h3>Status</h3>
                  <p className="sp-hint">{pillText}</p>
                  {live ? <button type="button" className="ed-btn" disabled={busy !== null} onClick={() => void unpublish()}>Unpublish</button> : null}
                  <button type="button" className="ed-btn" disabled={busy !== null} onClick={() => void trash()}>Move to trash</button>
                </div>
              </>
            ) : (
              <RevisionsPanel postId={post.id} refreshKey={revKey} onRestore={restoreRevision} />
            )}
          </aside>
        ) : null}
      </div>

      {state === "conflict" ? (
        <div className="ed-modal" role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" aria-describedby="conflict-desc" data-testid="conflict-dialog">
          <div className="ed-modal__card">
            <h2 id="conflict-title">This draft was changed somewhere else</h2>
            <p id="conflict-desc">Another tab or device saved a newer version. Nothing you typed here has been lost. Choose what to do:</p>
            <div className="ed-modal__actions">
              <button type="button" className="ed-btn" onClick={() => void loadLatest()}>Load latest</button>
              <button type="button" className="ed-btn ed-btn--primary" onClick={keepMine}>Keep mine (overwrite)</button>
              <button type="button" className="ed-btn" onClick={() => void copyMine()}>{copied ? "Copied" : "Copy my version"}</button>
            </div>
            <p className="sp-hint">“Load latest” keeps a backup of your text in this browser. “Keep mine” replaces the other version.</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
