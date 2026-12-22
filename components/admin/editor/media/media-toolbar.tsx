"use client";

import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MEDIA_MIN_PCT, MEDIA_MIN_PX, clampWidth, pctToPx, pxToPct, resetSize, round } from "@/lib/editor/media-size";
import { UploadError, uploadMedia } from "@/lib/storage/upload-client";
import { getUploadStore } from "./upload-store";

export interface MediaAttrs {
  mediaId: string | null;
  pendingId: string | null;
  alt?: string;
  caption: string | null;
  width: number | null;
  widthUnit: "px" | "%";
  height: number | null;
  ratio: number | null;
  aspectLocked: boolean;
  align: "left" | "center" | "right";
  wrap: boolean;
  layout: "inline" | "block";
  fit: "cover" | "contain";
  focal: { x: number; y: number } | null;
  posterId?: string | null;
  tracks?: Array<{ mediaId: string; label: string; srclang: string; kind: string }>;
}

interface Props {
  editor: Editor;
  isVideo: boolean;
  attrs: MediaAttrs;
  set: (p: Partial<MediaAttrs>) => void;
  natural: { w: number; h: number } | null;
  /** live rendered size of the media frame in px */
  rendered: { w: number; h: number } | null;
  column: number;
  anchor: HTMLElement | null;
  onReplace: (file: File) => void;
  onRemove: () => void;
}

const num = (s: string) => { const v = Number(s); return Number.isFinite(v) ? v : NaN; };

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`mt-field${wide ? " mt-field--wide" : ""}`}><span>{label}</span>{children}</label>;
}
function TB({ label, pressed, onClick, children, disabled, title }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; title?: string }) {
  return (
    <button type="button" className="mt-btn" aria-label={label} title={title ?? label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function MediaToolbar({ editor, isVideo, attrs: a, set, natural, rendered, column, anchor, onReplace, onRemove }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; sheet: boolean } | null>(null);
  const store = getUploadStore(editor);
  const inline = a.layout === "inline";

  // ---- placement: anchored to the node, kept inside the viewport; bottom sheet on narrow screens
  const setIfChanged = useCallback((n: { top: number; left: number; width: number; sheet: boolean }) => {
    setPos((p) => (p && Math.abs(p.top - n.top) < 1 && Math.abs(p.left - n.left) < 1 && p.width === n.width && p.sheet === n.sheet ? p : n));
  }, []);
  const place = useCallback(() => {
    if (!anchor || !ref.current) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    if (vw < 640) { setIfChanged({ top: 0, left: 0, width: vw, sheet: true }); return; }
    const r = anchor.getBoundingClientRect();
    const h = ref.current.offsetHeight;
    const w = Math.min(560, vw - 16);
    const headerH = 120; // sticky header + toolbar
    let top = r.bottom + 10;
    if (top + h > vh - 8) top = Math.max(headerH, r.top - h - 10);
    if (top + h > vh - 8) top = Math.max(headerH, vh - h - 8);
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8);
    setIfChanged({ top, left, width: w, sheet: false });
  }, [anchor, setIfChanged]);
  useLayoutEffect(() => { place(); });
  // While a node is being dragged the options panel must not sit between the pointer and the drop target.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const on = () => setDragging(true), off = () => setDragging(false);
    document.addEventListener("dragstart", on, true);
    for (const t of ["dragend", "drop"]) document.addEventListener(t, off, true);
    return () => {
      document.removeEventListener("dragstart", on, true);
      for (const t of ["dragend", "drop"]) document.removeEventListener(t, off, true);
    };
  }, []);
  useEffect(() => {
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [place]);

  // ---- width / height inputs (commit on Enter / blur / arrow keys)
  const unit = a.widthUnit;
  const curW = rendered?.w ?? 0;
  const shownW = unit === "%" ? (a.width ?? pxToPct(curW, column)) : Math.round(a.width && unit === "px" ? Math.min(a.width, column) : curW);
  const shownH = Math.round(rendered?.h ?? 0);
  const [wTxt, setWTxt] = useState(String(shownW));
  const [hTxt, setHTxt] = useState(String(shownH));
  const wFocus = useRef(false), hFocus = useRef(false);
  useEffect(() => { if (!wFocus.current) setWTxt(String(round(shownW))); }, [shownW]);
  useEffect(() => { if (!hFocus.current) setHTxt(String(shownH)); }, [shownH]);

  const commitW = (v: number) => {
    if (!Number.isFinite(v)) { setWTxt(String(round(shownW))); return; }
    const w = clampWidth(v, unit, column);
    set({ width: round(w) });
    setWTxt(String(round(w)));
  };
  const commitH = (v: number) => {
    if (!Number.isFinite(v) || v < MEDIA_MIN_PX / 2) { setHTxt(String(shownH)); return; }
    const h = Math.round(v);
    if (a.aspectLocked && rendered && rendered.h > 0) {
      const wPx = (rendered.w / rendered.h) * h;
      const w = unit === "%" ? pxToPct(wPx, column) : Math.round(wPx);
      set({ width: clampWidth(w, unit, column) });
    } else if (rendered) {
      set({ height: h, ratio: Math.min(10, Math.max(0.1, round(rendered.w / h, 4))) });
    }
  };
  const nudge = (e: React.KeyboardEvent<HTMLInputElement>, cur: number, commit: (v: number) => void) => {
    if (e.key === "Enter") { e.preventDefault(); commit(num(e.currentTarget.value)); }
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
      commit(cur + step);
    } else if (e.key === "Escape") { e.preventDefault(); editor.commands.focus(); }
    e.stopPropagation();
  };

  const toggleUnit = (u: "px" | "%") => {
    if (u === unit) return;
    const w = u === "%" ? pxToPct(curW, column) : pctToPx(a.width ?? pxToPct(curW, column), column);
    set({ widthUnit: u, width: clampWidth(w, u, column) });
  };

  const toggleLock = () => {
    if (a.aspectLocked) {
      const ratio = rendered && rendered.h ? round(rendered.w / rendered.h, 4) : natural ? round(natural.w / natural.h, 4) : null;
      set({ aspectLocked: false, ratio, height: rendered ? Math.round(rendered.h) : null });
    } else set({ aspectLocked: true, ratio: null, height: null });
  };

  const reset = () => set({ ...resetSize(natural?.w ?? null, column), aspectLocked: true, ratio: null, height: null, fit: "cover", focal: null });
  const fit = () => set({ width: 100, widthUnit: "%" });
  const setAlign = (align: MediaAttrs["align"]) => set({ align, ...(align === "center" ? { wrap: false } : {}) });
  const toggleWrap = () => {
    if (a.wrap) set({ wrap: false });
    else set({ wrap: true, ...(a.align === "center" ? { align: "left" as const } : {}) });
  };

  // ---- replace / poster / captions
  const replaceInput = useRef<HTMLInputElement>(null);
  const posterInput = useRef<HTMLInputElement>(null);
  const trackInput = useRef<HTMLInputElement>(null);
  const [aux, setAux] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [trackLang, setTrackLang] = useState("en");
  const [trackLabel, setTrackLabel] = useState("English");

  const uploadAux = async (file: File, kind: "image" | "track", apply: (id: string) => void) => {
    setAux({ busy: true, error: null });
    try {
      const m = await store.trackAux(uploadMedia(file, { kind }));
      apply(m.id);
      setAux({ busy: false, error: null });
    } catch (e) {
      setAux({ busy: false, error: e instanceof UploadError ? e.message : "The upload failed." });
    }
  };

  const altMissing = !isVideo && !(a.alt ?? "").trim();
  const focal = a.focal ?? { x: 0.5, y: 0.5 };

  const body = (
    <div
      ref={ref}
      className={`media-toolbar${pos?.sheet ? " media-toolbar--sheet" : ""}${dragging ? " media-toolbar--ghost" : ""}`}
      role="toolbar"
      aria-label={isVideo ? "Video options" : "Photo options"}
      data-media-ui
      data-media-toolbar
      style={pos && !pos.sheet ? { top: pos.top, left: pos.left, width: pos.width } : undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.preventDefault(); editor.commands.focus(); }
      }}
      onMouseDown={(e) => { if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) e.preventDefault(); }}
    >
      <div className="mt-row">
        <Field label="Width">
          <input
            data-first
            className="mt-input" inputMode="decimal" aria-label={`Width in ${unit === "%" ? "percent" : "pixels"}`}
            value={wTxt}
            onFocus={() => { wFocus.current = true; }}
            onChange={(e) => setWTxt(e.target.value)}
            onBlur={(e) => { wFocus.current = false; commitW(num(e.target.value)); }}
            onKeyDown={(e) => nudge(e, num(wTxt) || shownW, commitW)}
          />
        </Field>
        <div className="mt-seg" role="group" aria-label="Width unit">
          <TB label="Pixels" pressed={unit === "px"} onClick={() => toggleUnit("px")}>px</TB>
          <TB label="Percent of column" pressed={unit === "%"} onClick={() => toggleUnit("%")}>%</TB>
        </div>
        <TB label={a.aspectLocked ? "Aspect ratio locked. Unlock" : "Aspect ratio unlocked. Lock"} pressed={a.aspectLocked} onClick={toggleLock}>
          {a.aspectLocked ? "🔒" : "🔓"}
        </TB>
        <Field label="Height">
          <input
            className="mt-input" inputMode="decimal" aria-label="Height in pixels"
            value={hTxt}
            onFocus={() => { hFocus.current = true; }}
            onChange={(e) => setHTxt(e.target.value)}
            onBlur={(e) => { hFocus.current = false; commitH(num(e.target.value)); }}
            onKeyDown={(e) => nudge(e, num(hTxt) || shownH, commitH)}
          />
        </Field>
        <output className="mt-readout" data-testid="media-readout" aria-live="polite">
          {unit === "%" ? `${round(shownW)}%` : `${Math.round(rendered?.w ?? 0)} × ${Math.round(rendered?.h ?? 0)} px`}
        </output>
      </div>

      <div className="mt-row">
        <TB label="Reset to natural size" onClick={reset}>Reset</TB>
        <TB label="Fit to column width" onClick={fit}>Fit</TB>
        <span className="mt-sep" aria-hidden="true" />
        <div className="mt-seg" role="group" aria-label="Layout">
          <TB label="Standalone (own line)" pressed={!inline} onClick={() => editor.commands.setMediaLayout("block")}>Block</TB>
          <TB label="Inline with text" pressed={inline} onClick={() => editor.commands.setMediaLayout("inline")}>Inline</TB>
        </div>
        {!inline ? (
          <>
            <div className="mt-seg" role="group" aria-label="Alignment">
              <TB label="Align left" pressed={a.align === "left"} onClick={() => setAlign("left")}>L</TB>
              <TB label="Align centre" pressed={a.align === "center"} onClick={() => setAlign("center")}>C</TB>
              <TB label="Align right" pressed={a.align === "right"} onClick={() => setAlign("right")}>R</TB>
            </div>
            <TB label="Wrap text around" pressed={a.wrap} onClick={toggleWrap} title="Wrap text around (floats left or right)">Wrap</TB>
          </>
        ) : null}
        {!a.aspectLocked ? (
          <div className="mt-seg" role="group" aria-label="Fit">
            <TB label="Crop to frame (cover)" pressed={a.fit === "cover"} onClick={() => set({ fit: "cover" })}>Crop</TB>
            <TB label="Fit inside frame (contain)" pressed={a.fit === "contain"} onClick={() => set({ fit: "contain" })}>Contain</TB>
          </div>
        ) : null}
      </div>

      {!a.aspectLocked && a.fit === "cover" ? (
        <div className="mt-row">
          <Field label="Focus ↔"><input type="range" min={0} max={100} value={Math.round(focal.x * 100)} aria-label="Crop focal point, horizontal" onChange={(e) => set({ focal: { x: Number(e.target.value) / 100, y: focal.y } })} /></Field>
          <Field label="Focus ↕"><input type="range" min={0} max={100} value={Math.round(focal.y * 100)} aria-label="Crop focal point, vertical" onChange={(e) => set({ focal: { x: focal.x, y: Number(e.target.value) / 100 } })} /></Field>
        </div>
      ) : null}

      {!isVideo ? (
        <div className="mt-row">
          <Field label="Alt text" wide>
            <input className="mt-input mt-input--text" aria-label="Alt text" placeholder="Describe the photo for people who can't see it" value={a.alt ?? ""} maxLength={600} onChange={(e) => set({ alt: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") editor.commands.focus(); e.stopPropagation(); }} />
          </Field>
          {altMissing ? <p className="mt-warn" role="status">Add alt text so screen-reader users know what this photo shows.</p> : null}
        </div>
      ) : (
        <div className="mt-row mt-row--wrap">
          <TB label={a.posterId ? "Replace poster image" : "Add poster image"} disabled={aux.busy} onClick={() => posterInput.current?.click()}>{a.posterId ? "Change poster" : "Poster image"}</TB>
          {a.posterId ? <TB label="Remove poster image" onClick={() => set({ posterId: null })}>Remove poster</TB> : null}
          <input ref={posterInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden aria-label="Poster image file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void uploadAux(f, "image", (id) => set({ posterId: id })); }} />
          <span className="mt-sep" aria-hidden="true" />
          <Field label="Language"><input className="mt-input mt-input--sm" aria-label="Caption track language code" value={trackLang} maxLength={8} onChange={(e) => setTrackLang(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></Field>
          <Field label="Label"><input className="mt-input mt-input--md" aria-label="Caption track label" value={trackLabel} maxLength={60} onChange={(e) => setTrackLabel(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></Field>
          <TB label="Add captions file (.vtt)" disabled={aux.busy} onClick={() => trackInput.current?.click()}>Add captions (.vtt)</TB>
          <input ref={trackInput} type="file" accept=".vtt,text/vtt" hidden aria-label="Captions file" onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (!f) return;
            void uploadAux(f, "track", (id) => set({ tracks: [...(a.tracks ?? []), { mediaId: id, label: trackLabel.trim() || trackLang, srclang: trackLang.trim() || "en", kind: "captions" }] }));
          }} />
          {(a.tracks ?? []).map((t, i) => (
            <span key={t.mediaId} className="mt-chip">{t.label} ({t.srclang})
              <button type="button" aria-label={`Remove captions ${t.label}`} onClick={() => set({ tracks: (a.tracks ?? []).filter((_, j) => j !== i) })}>×</button>
            </span>
          ))}
        </div>
      )}
      {aux.busy ? <p className="mt-note" role="status">Uploading…</p> : null}
      {aux.error ? <p className="mt-warn" role="alert">{aux.error}</p> : null}

      <div className="mt-row">
        {!inline ? (
          <>
            <TB label="Move up" onClick={() => editor.commands.moveMedia("up")} title="Move up (Alt+↑)">↑ Up</TB>
            <TB label="Move down" onClick={() => editor.commands.moveMedia("down")} title="Move down (Alt+↓)">↓ Down</TB>
          </>
        ) : null}
        <TB label={isVideo ? "Replace video file" : "Replace photo file"} onClick={() => replaceInput.current?.click()}>Replace</TB>
        <input ref={replaceInput} type="file" accept={isVideo ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp,image/avif,image/gif"} hidden aria-label="Replacement file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onReplace(f); }} />
        <TB label="Remove" onClick={onRemove}>Remove</TB>
        <span className="mt-hint">{MEDIA_MIN_PCT}%–100% · Shift keeps ratio while dragging</span>
      </div>
    </div>
  );
  return createPortal(body, document.body);
}
