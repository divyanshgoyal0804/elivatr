import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { UploadError, uploadMedia, type UploadedMedia } from "@/lib/storage/upload-client";

/**
 * Editor-level store of in-flight media uploads (one per editor instance).
 *
 * A freshly inserted file becomes a media node with `mediaId: null` and a `pendingId`; the File + progress live ONLY here
 * (and the node view makes its own object URL for the preview) — never in the document. On success the node gets
 * `mediaId`. Pending/failed nodes are omitted from saves and block publishing:
 *
 *   hasPendingUploads(editor)   → boolean   (Task 12's publish gate)
 *   pendingUploadCount(editor)  → number    (header badge; counts uploading + failed + aux uploads)
 *   editor.storage.mediaUploads → the store (subscribe(fn) / getSnapshot())
 */
export type UploadStatus = "uploading" | "failed";
export interface PendingUpload {
  id: string;
  kind: "image" | "video";
  file: File;
  status: UploadStatus;
  fraction: number;
  stage: "preparing" | "uploading" | "processing" | "done";
  error: string | null;
  /** true when this upload replaces the media of an existing node (node keeps its old mediaId meanwhile). */
  replace: boolean;
  controller: AbortController;
}
export interface UploadSnapshot { count: number; items: ReadonlyMap<string, PendingUpload> }

export type MediaResult = UploadedMedia;

export class UploadStore {
  private items = new Map<string, PendingUpload>();
  private aux = 0;
  private listeners = new Set<() => void>();
  private snap: UploadSnapshot = { count: 0, items: new Map() };
  constructor(private editor: Editor) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  get = (id: string) => this.items.get(id);
  count = () => this.items.size + this.aux;
  hasPending = () => this.count() > 0;

  private emit() {
    this.snap = { count: this.count(), items: new Map(this.items) };
    this.listeners.forEach((l) => l());
  }

  /** Registers a short-lived non-node upload (poster, caption track) so it shows in the pending count. */
  async trackAux<T>(p: Promise<T>): Promise<T> {
    this.aux++; this.emit();
    try { return await p; } finally { this.aux--; this.emit(); }
  }

  start(pendingId: string, file: File, kind: "image" | "video", replace = false) {
    this.items.get(pendingId)?.controller.abort();
    const item: PendingUpload = { id: pendingId, kind, file, status: "uploading", fraction: 0, stage: "preparing", error: null, replace, controller: new AbortController() };
    this.items.set(pendingId, item);
    this.emit();
    void this.run(item);
  }

  retry(pendingId: string) {
    const old = this.items.get(pendingId);
    if (old) this.start(pendingId, old.file, old.kind, old.replace);
  }

  /** Stops the upload and removes the node (or, for a replace, just clears the pending marker). */
  cancel(pendingId: string) {
    const it = this.items.get(pendingId);
    it?.controller.abort();
    this.items.delete(pendingId);
    this.emit();
    this.finishNode(pendingId, null);
  }

  /** Aborts uploads whose node was deleted from the document. Called after every doc change. */
  reconcile() {
    if (!this.items.size) return;
    const live = new Set<string>();
    this.editor.state.doc.descendants((n) => { if (n.attrs.pendingId) live.add(n.attrs.pendingId as string); });
    let changed = false;
    for (const [id, it] of this.items) {
      if (!live.has(id)) { it.controller.abort(); this.items.delete(id); changed = true; }
    }
    if (changed) this.emit();
  }

  private patch(item: PendingUpload, p: Partial<PendingUpload>) {
    if (this.items.get(item.id) !== item) return;
    Object.assign(item, p);
    this.emit();
  }

  private async run(item: PendingUpload) {
    try {
      const media = await uploadMedia(item.file, {
        kind: item.kind,
        signal: item.controller.signal,
        onProgress: (p) => this.patch(item, { fraction: p.fraction }),
        onStage: (stage) => this.patch(item, { stage }),
      });
      if (this.items.get(item.id) !== item) return; // cancelled / node removed
      this.items.delete(item.id);
      this.emit();
      this.finishNode(item.id, media);
    } catch (e) {
      if (this.items.get(item.id) !== item) return;
      if (e instanceof UploadError && e.code === "aborted") return;
      this.patch(item, { status: "failed", error: e instanceof UploadError ? e.message : "The upload failed. Please try again." });
    }
  }

  /** Writes the result to the node with this pendingId; `null` result = cancelled (remove new node / unmark replace). */
  private finishNode(pendingId: string, media: MediaResult | null) {
    const { state, view } = this.editor;
    let found: { pos: number; type: string; attrs: Record<string, unknown> } | null = null;
    state.doc.descendants((n, pos) => {
      if (found) return false;
      if (n.attrs.pendingId === pendingId) { found = { pos, type: n.type.name, attrs: n.attrs }; return false; }
      return true;
    });
    if (!found) return;
    const { pos, attrs } = found as { pos: number; type: string; attrs: Record<string, unknown> };
    const tr = state.tr;
    if (!media) {
      if (attrs.mediaId) tr.setNodeMarkup(pos, undefined, { ...attrs, pendingId: null });
      else { tr.delete(pos, pos + state.doc.nodeAt(pos)!.nodeSize); }
    } else {
      const next: Record<string, unknown> = { ...attrs, mediaId: media.id, pendingId: null };
      if (!attrs.mediaId || attrs.width == null) {
        // brand-new node: start at natural size (the stylesheet caps it to the column)
        next.width = media.width ? Math.min(media.width, 3000) : 100;
        next.widthUnit = media.width ? "px" : "%";
      }
      tr.setNodeMarkup(pos, undefined, next);
      tr.setMeta("addToHistory", false);
    }
    // keep the user's selection; if the node was selected, keep it selected
    const sel = state.selection;
    if (sel instanceof NodeSelection && sel.from === pos && media) tr.setSelection(NodeSelection.create(tr.doc, pos));
    view.dispatch(tr);
  }
}

export function getUploadStore(editor: Editor): UploadStore {
  const slot = (editor.storage as unknown as { mediaUploads: { store: UploadStore | null } }).mediaUploads;
  return (slot.store ??= new UploadStore(editor));
}
export const hasPendingUploads = (editor: Editor | null | undefined) => (editor ? getUploadStore(editor).hasPending() : false);
export const pendingUploadCount = (editor: Editor | null | undefined) => (editor ? getUploadStore(editor).count() : 0);
