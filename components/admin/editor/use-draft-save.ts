"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveState } from "./types";

export interface SavePayload { title: string; doc: unknown }

/**
 * Manual draft saving: PUT /api/admin/posts/:id/draft/ { title, doc, baseRevision } → { draftRevision, savedAt }.
 * (Task 12 layers debounced autosave, conflict UI and revisions on this contract.)
 */
export function useDraftSave(opts: { id: string; initialRevision: number; getPayload: () => SavePayload }) {
  const { id, initialRevision, getPayload } = opts;
  const [state, setState] = useState<SaveState>("saved");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const revision = useRef(initialRevision);
  const version = useRef(0); // bumps on every edit
  const inFlight = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCount = useRef(0);
  const getPayloadRef = useRef(getPayload);
  getPayloadRef.current = getPayload;

  const markDirty = useCallback(() => {
    version.current += 1;
    setState((s) => (s === "saving" ? s : s === "offline" ? s : "unsaved"));
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) return false;
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    inFlight.current = true;
    const startedAt = version.current;
    setState("saving");
    setMessage(null);
    try {
      const { title, doc } = getPayloadRef.current();
      const res = await fetch(`/api/admin/posts/${id}/draft/`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, doc, baseRevision: revision.current }),
        credentials: "same-origin",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string; draftRevision?: number } | string } | null;
        const msg = typeof body?.error === "object" ? body.error?.message : typeof body?.error === "string" ? body.error : undefined;
        setMessage(msg ?? `Save failed (${res.status}).`);
        setState(res.status >= 500 ? "offline" : "failed");
        if (res.status >= 500) scheduleRetry();
        return false;
      }
      const data = (await res.json()) as { draftRevision: number; savedAt: string };
      revision.current = data.draftRevision;
      retryCount.current = 0;
      setSavedAt(data.savedAt);
      setState(version.current === startedAt ? "saved" : "unsaved");
      return true;
    } catch {
      setState("offline");
      setMessage("You appear to be offline. Retrying…");
      scheduleRetry();
      return false;
    } finally {
      inFlight.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function scheduleRetry() {
    const delay = Math.min(30_000, 3_000 * 2 ** retryCount.current++);
    retryTimer.current = setTimeout(() => void save(), delay);
  }

  useEffect(() => {
    const online = () => { if (state === "offline") void save(); };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [state, save]);

  useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current); }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (state === "unsaved" || state === "offline" || state === "failed" || state === "saving") { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  return { state, savedAt, message, save, markDirty };
}
