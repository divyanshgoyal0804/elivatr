"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearMirror, writeMirror } from "@/lib/editor/local-mirror";
import { createSaveQueue } from "@/lib/editor/save-queue";
import { canSend, initialSave, retryDelay, saveReducer, type SaveEvent, type SaveMachine } from "@/lib/editor/save-machine";
import type { PostSettings, SettingsErrors } from "@/lib/posts/settings-types";

export interface SavePayload { title: string; doc: unknown; settings: PostSettings }

const DEBOUNCE_MS = 1500;

/** JSON with sorted object keys: Postgres jsonb does not preserve key order, so compare structurally. */
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const BEACON_LIMIT = 60_000;

/**
 * Autosave for the draft: PUT /api/admin/posts/:id/draft/ { title, doc, settings, baseRevision, clientSeq, manual }.
 *  - debounced 1.5s after typing stops, plus on blur (`flushNow`), tab hide and page hide (sendBeacon fallback)
 *  - the unsaved text is mirrored to localStorage; nothing is ever dropped on 401 / 409 / network failure
 *  - 409 → `conflict` (the UI offers load latest / keep mine / copy); 401 → `signedout` (keeps retrying);
 *    network / 5xx → `offline` with exponential backoff
 *  - a monotonic sequence stops an older in-flight response from overwriting newer local state (see save-machine.ts)
 */
export function useDraftSave(opts: { id: string; initialRevision: number; getPayload: () => SavePayload; onFieldErrors?: (e: SettingsErrors) => void; onSaved?: (manual: boolean) => void }) {
  const { id, initialRevision } = opts;
  const machine = useRef<SaveMachine>(initialSave(initialRevision));
  const [view, setView] = useState<SaveMachine>(machine.current);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mirrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualNext = useRef(false);
  /** The last request whose outcome is unknown (network error / 5xx): the server may have applied it even though we never saw the reply. */
  const ambiguous = useRef<{ seq: number; title: string; doc: string } | null>(null);
  const flushRef = useRef<() => Promise<boolean>>(async () => false);

  const dispatch = useCallback((e: SaveEvent) => {
    machine.current = saveReducer(machine.current, e);
    setView(machine.current);
  }, []);

  const mirror = useCallback(() => {
    mirrorTimer.current = null;
    // nothing unsaved (the server already has it): never leave a stale browser copy behind
    if (machine.current.seq === machine.current.savedSeq && machine.current.inflightSeq === null) return;
    const p = optsRef.current.getPayload();
    writeMirror(id, { base: machine.current.revision, at: Date.now(), title: p.title, doc: p.doc, settings: p.settings });
  }, [id]);

  const clearTimers = () => {
    if (debounce.current) clearTimeout(debounce.current);
    if (retry.current) clearTimeout(retry.current);
    debounce.current = retry.current = null;
  };

  const scheduleRetry = useCallback(() => {
    if (retry.current) clearTimeout(retry.current);
    retry.current = setTimeout(() => { retry.current = null; void flushRef.current(); }, retryDelay(machine.current.retries));
  }, []);

  /** After a 409: if the server's draft is exactly what an earlier unanswered request of ours sent, adopt its revision and carry on. */
  const adoptOwnWrite = useCallback(async (prev: { seq: number; title: string; doc: string }): Promise<boolean> => {
    try {
      const r = await fetch(`/api/admin/posts/${id}/draft/`, { credentials: "same-origin" });
      if (!r.ok) return false;
      const d = (await r.json()) as { title?: string; doc?: unknown; draftRevision?: number };
      if (typeof d.draftRevision !== "number" || (d.title ?? "").trim() !== prev.title || canon(d.doc) !== prev.doc) return false;
      ambiguous.current = null;
      // acknowledge the unanswered request, then let the queue send whatever is newer on top of the right revision
      dispatch({ type: "ok", sentSeq: prev.seq, revision: d.draftRevision });
      if (machine.current.seq > machine.current.savedSeq) debounce.current = setTimeout(() => void flushRef.current(), 50);
      return true;
    } catch {
      return false;
    }
  }, [id, dispatch]);

  /** One request at a time (see save-queue.ts). Everything else goes through `flush`, which queues behind it. */
  const send = useCallback(async (): Promise<boolean> => {
    const m = machine.current;
    if (!canSend(m)) return m.status === "saved";
    clearTimers();
    dispatch({ type: "start" });
    const sentSeq = machine.current.seq;
    const manual = manualNext.current;
    manualNext.current = false;
    const payload = optsRef.current.getPayload();
    const sentCanon = { seq: sentSeq, title: payload.title.trim(), doc: canon(payload.doc) };
    // make sure the copy on disk is current before the network is involved
    writeMirror(id, { base: machine.current.revision, at: Date.now(), title: payload.title, doc: payload.doc, settings: payload.settings });
    try {
      const res = await fetch(`/api/admin/posts/${id}/draft/`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, baseRevision: machine.current.revision, clientSeq: sentSeq, manual }),
        credentials: "same-origin",
      });
      const body = (await res.json().catch(() => null)) as { draftRevision?: number; savedAt?: string; fieldErrors?: SettingsErrors; error?: { message?: string; draftRevision?: number } | string } | null;
      if (res.ok && typeof body?.draftRevision === "number") {
        ambiguous.current = null;
        dispatch({ type: "ok", sentSeq, revision: body.draftRevision });
        setSavedAt(body.savedAt ?? null);
        setMessage(null);
        optsRef.current.onFieldErrors?.(body.fieldErrors ?? {});
        optsRef.current.onSaved?.(manual);
        if (machine.current.seq === sentSeq) {
          if (mirrorTimer.current) { clearTimeout(mirrorTimer.current); mirrorTimer.current = null; }
          clearMirror(id);
        }
        else { mirror(); debounce.current = setTimeout(() => void flushRef.current(), 300); }
        return true;
      }
      const errObj = typeof body?.error === "object" ? body.error : undefined;
      if (manual) manualNext.current = true; // the explicit save did not land: whatever is sent next must still create the manual revision
      if (res.status === 409 && ambiguous.current && (await adoptOwnWrite(ambiguous.current))) {
        // The "conflict" is our own earlier request: its reply was lost but the server applied it. Not a real conflict.
        return false;
      }
      if (res.status === 409) {
        dispatch({ type: "conflict", sentSeq, serverRevision: errObj?.draftRevision ?? machine.current.revision });
        setMessage("This draft was changed somewhere else.");
      } else if (res.status === 401) {
        dispatch({ type: "unauthorized", sentSeq });
        setMessage("Your session has expired. Sign in again; your text is kept and will save automatically.");
        scheduleRetry();
      } else if (res.status >= 500 || res.status === 408 || res.status === 429) {
        ambiguous.current = sentCanon;
        dispatch({ type: "network", sentSeq });
        setMessage(errObj?.message ?? "The server is not responding. Retrying…");
        scheduleRetry();
      } else {
        dispatch({ type: "rejected", sentSeq });
        setMessage(errObj?.message ?? (typeof body?.error === "string" ? body.error : `Save failed (${res.status}).`));
      }
      return false;
    } catch {
      if (manual) manualNext.current = true;
      ambiguous.current = sentCanon;
      dispatch({ type: "network", sentSeq });
      setMessage("You appear to be offline. Retrying…");
      scheduleRetry();
      return false;
    }
  }, [id, dispatch, mirror, scheduleRetry, adoptOwnWrite]);
  const sendRef = useRef(send);
  sendRef.current = send;
  const queue = useRef(createSaveQueue(() => sendRef.current()));
  const flush = useCallback((): Promise<boolean> => queue.current.enqueue(), []);
  flushRef.current = flush;

  /** Call on every local change (typing, title, settings). */
  const markDirty = useCallback(() => {
    dispatch({ type: "edit" });
    if (!mirrorTimer.current) mirrorTimer.current = setTimeout(mirror, 400);
    if (debounce.current) clearTimeout(debounce.current);
    const s = machine.current.status;
    if (s !== "conflict" && s !== "offline" && s !== "signedout") debounce.current = setTimeout(() => void flushRef.current(), DEBOUNCE_MS);
  }, [dispatch, mirror]);

  /** Save right now (blur, tab hide, Publish, Preview). Resolves true once everything typed so far is on the server. */
  const flushNow = useCallback(async (): Promise<boolean> => {
    await queue.current.settled();
    if (machine.current.seq === machine.current.savedSeq) return machine.current.status === "saved";
    return flush();
  }, [flush]);

  /** Explicit save (Cmd/Ctrl+S): always sent, creates a `manual` revision. */
  const save = useCallback(async (): Promise<boolean> => {
    // No waiting loop: the flag + edit are recorded now; the queue sends ONE request (manual) after any in-flight
    // autosave returns, using the revision that autosave returned. A pending autosave coalesces into it.
    manualNext.current = true;
    dispatch({ type: "edit" });
    return flush();
  }, [dispatch, flush]);

  /** Conflict resolution: keep my text and overwrite the server copy. */
  const keepMine = useCallback(() => {
    dispatch({ type: "keepMine" });
    void flush();
  }, [dispatch, flush]);

  /** Conflict resolution / restore: the editor now shows server revision `revision`. */
  const adopt = useCallback((revision: number) => {
    clearTimers();
    clearMirror(id);
    dispatch({ type: "loadedLatest", revision });
    setMessage(null);
  }, [dispatch, id]);

  // flush when the editor/tab loses attention; keep retrying when the tab regains focus or the network returns
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") { if (machine.current.seq > machine.current.savedSeq) void flushRef.current(); }
      else if (machine.current.status === "offline" || machine.current.status === "signedout") void flushRef.current();
    };
    const onOnline = () => { if (machine.current.status === "offline") void flushRef.current(); };
    const onFocus = () => { if (machine.current.status === "signedout") void flushRef.current(); };
    // Leaving the page: sendBeacon can't be cancelled by the browser the way fetch can.
    const onPageHide = () => {
      const m = machine.current;
      if (m.inflightSeq !== null || m.seq <= m.savedSeq || m.status === "conflict" || m.status === "signedout") return;
      const p = optsRef.current.getPayload();
      writeMirror(id, { base: m.revision, at: Date.now(), title: p.title, doc: p.doc, settings: p.settings });
      const json = JSON.stringify({ ...p, baseRevision: m.revision, clientSeq: m.seq });
      if (json.length < BEACON_LIMIT) navigator.sendBeacon?.(`/api/admin/posts/${id}/draft/`, new Blob([json], { type: "application/json" }));
    };
    const warn = (e: BeforeUnloadEvent) => {
      const m = machine.current;
      if (m.seq > m.savedSeq && (m.status === "conflict" || m.status === "signedout" || m.status === "failed" || m.status === "offline")) { e.preventDefault(); e.returnValue = ""; }
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", warn);
      clearTimers();
      if (mirrorTimer.current) clearTimeout(mirrorTimer.current);
    };
  }, [id]);

  return {
    state: view.status,
    savedAt,
    message,
    revision: view.revision,
    conflict: view.status === "conflict" ? { serverRevision: view.serverRevision } : null,
    save,
    flushNow,
    markDirty,
    keepMine,
    adopt,
    getRevision: () => machine.current.revision,
  };
}
