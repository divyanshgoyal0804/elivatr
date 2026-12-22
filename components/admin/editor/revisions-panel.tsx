"use client";

import { createElement, Fragment, useCallback, useEffect, useState } from "react";
import { renderDoc } from "@/lib/editor/renderer";
import type { Doc } from "@/lib/editor/schema";

interface RevItem { id: string; kind: "autosave" | "manual" | "publish"; createdAt: string; title: string; author: string | null; live: boolean }
interface RevFull { id: string; kind: RevItem["kind"]; createdAt: string; meta: { title: string }; doc: Doc; media: Record<string, { width: number | null; height: number | null; variants: number[]; mime: string }> }

const KIND: Record<RevItem["kind"], string> = { autosave: "Autosave", manual: "Saved", publish: "Published" };
const fmt = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function RevisionsPanel({ postId, refreshKey, onRestore }: { postId: string; refreshKey: number; onRestore: (revisionId: string) => Promise<void> }) {
  const [items, setItems] = useState<RevItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<RevFull | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/posts/${postId}/revisions/`, { credentials: "same-origin" });
      if (!r.ok) throw new Error();
      setItems(((await r.json()) as { revisions: RevItem[] }).revisions);
      setError(null);
    } catch {
      setError("Could not load revisions.");
    }
  }, [postId]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  async function preview(id: string) {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/posts/${postId}/revisions/${id}/`, { credentials: "same-origin" });
      if (!r.ok) throw new Error();
      setOpen((await r.json()) as RevFull);
    } catch {
      setError("Could not open that revision.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rv" data-testid="revisions-panel">
      {error ? <p className="sp-error" role="alert">{error}</p> : null}
      {!items ? <p className="sp-hint">Loading…</p> : items.length === 0 ? <p className="sp-hint">No revisions yet. They appear as you write.</p> : (
        <ol className="rv-list">
          {items.map((r) => (
            <li key={r.id} className="rv-item" data-kind={r.kind}>
              <div>
                <p className="rv-kind"><span className={`rv-badge rv-badge--${r.kind}`}>{KIND[r.kind]}</span>{r.live ? <span className="rv-live">Live</span> : null}</p>
                <p className="rv-meta"><time dateTime={r.createdAt}>{fmt(r.createdAt)}</time>{r.author ? ` · ${r.author}` : ""}</p>
              </div>
              <button type="button" className="ed-btn" disabled={busy} onClick={() => void preview(r.id)} aria-label={`Preview revision from ${fmt(r.createdAt)}`}>Preview</button>
            </li>
          ))}
        </ol>
      )}
      {open ? (
        <div className="ed-modal" role="dialog" aria-modal="true" aria-label="Revision preview">
          <div className="ed-modal__card ed-modal__card--wide">
            <div className="ed-modal__head">
              <h2>{KIND[open.kind]} · {fmt(open.createdAt)}</h2>
              <button type="button" className="ed-btn" onClick={() => setOpen(null)}>Close</button>
            </div>
            <p className="sp-hint">Read-only preview. Restoring makes this version your draft; nothing is published.</p>
            <div className="rv-render" data-testid="revision-render">
              <h3 className="rv-title">{open.meta.title || "Untitled"}</h3>
              <div className="doc">{createElement(Fragment, null, renderDoc(open.doc, { media: new Map(Object.entries(open.media)) }))}</div>
            </div>
            <div className="ed-modal__foot">
              <button type="button" className="ed-btn ed-btn--primary" disabled={busy} onClick={async () => { setBusy(true); try { await onRestore(open.id); } finally { setBusy(false); } }}>Restore as draft</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
