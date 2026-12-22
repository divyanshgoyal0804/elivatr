"use client";

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent } from "react";
import { MEDIA_MIN_PCT, MEDIA_MIN_PX, clampWidth, mediaClassNames, mediaCssVars, pxToPct, round } from "@/lib/editor/media-size";
import { MediaToolbar, type MediaAttrs } from "./media-toolbar";
import { getUploadStore } from "./upload-store";

type Handle = "nw" | "ne" | "sw" | "se" | "e" | "w" | "n" | "s";
const HANDLES: Handle[] = ["nw", "ne", "sw", "se", "e", "w", "n", "s"];

/** Content-box width of the editor column (what "100%" means for a media node). */
function columnWidth(root: HTMLElement) {
  const cs = getComputedStyle(root);
  return Math.max(1, root.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0"));
}

export function MediaNodeView(props: ReactNodeViewProps) {
  const { node, editor, selected, updateAttributes, deleteNode } = props;
  const a = node.attrs as unknown as MediaAttrs;
  const isVideo = node.type.name === "video" || node.type.name === "inlineVideo";
  const inline = node.type.name.startsWith("inline");
  const store = getUploadStore(editor);
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const pending = a.pendingId ? snap.items.get(a.pendingId) : undefined;

  // Preview of a file that is still uploading: an object URL that lives ONLY in this component.
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const file = pending?.file;
  useEffect(() => {
    if (!file) { setObjectUrl(null); return; }
    const u = URL.createObjectURL(file);
    setObjectUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const frameRef = useRef<HTMLSpanElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setContainer(wrapRef.current?.parentElement ?? null), []);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [rendered, setRendered] = useState<{ w: number; h: number } | null>(null);
  const [column, setColumn] = useState(720);
  const [drag, setDrag] = useState<{ w: number; h: number; unit: "px" | "%"; keep: boolean } | null>(null);

  const measure = useCallback(() => {
    const f = frameRef.current;
    if (!f) return;
    const r = f.getBoundingClientRect();
    setRendered((p) => (p && Math.abs(p.w - r.width) < 0.5 && Math.abs(p.h - r.height) < 0.5 ? p : { w: r.width, h: r.height }));
    setColumn(columnWidth(editor.view.dom as HTMLElement));
  }, [editor]);
  useEffect(() => {
    const f = frameRef.current;
    if (!f) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(f);
    ro.observe(editor.view.dom);
    return () => ro.disconnect();
  }, [measure, editor]);

  const set = useCallback((p: Partial<MediaAttrs>) => updateAttributes(p as Record<string, unknown>), [updateAttributes]);

  // ---- resize by dragging handles (pointer events; Shift or the aspect lock keeps the ratio)
  const onHandleDown = (h: Handle) => (e: RPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const frame = frameRef.current;
    if (!frame) return;
    const start = frame.getBoundingClientRect();
    const col = columnWidth(editor.view.dom as HTMLElement);
    const sx = e.clientX, sy = e.clientY;
    const ratio = start.width / Math.max(1, start.height);
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const unit = a.widthUnit;
    let last = { w: start.width, h: start.height, unit, keep: true };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      const east = h.includes("e"), west = h.includes("w"), north = h === "n" || h === "nw" || h === "ne", south = h === "s" || h === "sw" || h === "se";
      const keep = a.aspectLocked || ev.shiftKey ? !(h === "n" || h === "s") : false;
      let w = start.width, hh = start.height;
      if (east) w = start.width + dx; else if (west) w = start.width - dx;
      if (north) hh = start.height - dy; else if (south) hh = start.height + dy;
      if (h === "n" || h === "s") { hh = Math.max(MEDIA_MIN_PX, hh); }
      else {
        w = Math.min(col, Math.max(MEDIA_MIN_PX, w));
        if (keep || h === "e" || h === "w") hh = (h === "e" || h === "w") && !(a.aspectLocked || ev.shiftKey) ? start.height : w / ratio;
        else hh = Math.max(MEDIA_MIN_PX, hh);
      }
      last = { w, h: hh, unit, keep: keep || ((h === "e" || h === "w") && !!(a.aspectLocked || ev.shiftKey)) };
      setDrag(last);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      const l = last;
      setDrag(null);
      const wVal = l.unit === "%" ? clampWidth(pxToPct(l.w, col), "%", col) : Math.round(clampWidth(l.w, "px", col));
      const patch: Partial<MediaAttrs> = { width: wVal };
      const lockedNow = a.aspectLocked || l.keep;
      if (!lockedNow || (h === "n" || h === "s")) {
        if (Math.abs(l.h - start.height) > 0.5 || h === "n" || h === "s") {
          patch.aspectLocked = false;
          patch.height = Math.round(l.h);
          patch.ratio = Math.min(10, Math.max(0.1, round(l.w / Math.max(1, l.h), 4)));
        }
      }
      set(patch);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  // ---- live style (drag preview overrides stored size)
  const attrsForCss = drag
    ? { ...a, width: drag.unit === "%" ? clampWidth(pxToPct(drag.w, column), "%", column) : Math.round(drag.w), ...(drag.keep ? {} : { aspectLocked: false, ratio: drag.w / drag.h }) }
    : a;
  const vars = mediaCssVars(attrsForCss, natural?.w);
  const cls = mediaClassNames(attrsForCss) + (selected ? " is-selected" : "") + (pending ? " is-pending" : "");

  // The Tiptap container element IS the <figure>/<span> in the document flow (so floats/margins/widths act on it).
  // Its classes / size variables / data attributes are synced here because Tiptap only sets them at creation.
  const managed = useRef<{ cls: string[]; vars: string[] }>({ cls: [], vars: [] });
  const clsKey = cls, varsKey = JSON.stringify(vars);
  useLayoutEffect(() => {
    const c = container;
    if (!c) return;
    managed.current.cls.forEach((x) => c.classList.remove(x));
    managed.current.vars.forEach((x) => c.style.removeProperty(x));
    const nextCls = clsKey.split(" ").filter(Boolean);
    nextCls.forEach((x) => c.classList.add(x));
    const nextVars = Object.keys(JSON.parse(varsKey) as Record<string, string>);
    for (const [k, v] of Object.entries(JSON.parse(varsKey) as Record<string, string>)) c.style.setProperty(k, v);
    managed.current = { cls: nextCls, vars: nextVars };
    c.dataset.type = node.type.name;
  }, [container, clsKey, varsKey, node.type.name]);

  const src = objectUrl ?? (a.mediaId ? `/media/${a.mediaId}/` : undefined);
  const poster = a.posterId ? `/media/${a.posterId}/` : undefined;
  const readout = drag
    ? drag.unit === "%" ? `${round(clampWidth(pxToPct(drag.w, column), "%", column))}%` : `${Math.round(drag.w)} × ${Math.round(drag.h)} px`
    : null;

  const onReplace = (f: File) => {
    const id = crypto.randomUUID();
    set({ pendingId: id });
    store.start(id, f, isVideo ? "video" : "image", true);
  };

  const mediaEl = isVideo ? (
    <video
      src={src} poster={poster} controls preload="metadata" playsInline
      onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth) setNatural({ w: v.videoWidth, h: v.videoHeight }); measure(); }}
    >
      {(a.tracks ?? []).map((t) => <track key={t.mediaId} src={`/media/${t.mediaId}/`} label={t.label} srcLang={t.srclang} kind={t.kind} />)}
    </video>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={a.alt ?? ""} draggable={false} onLoad={(e) => { const i = e.currentTarget; setNatural({ w: i.naturalWidth, h: i.naturalHeight }); measure(); }} />
  );

  const showCaption = !inline && (selected || !!a.caption);

  return (
    <NodeViewWrapper as="span" className="doc-media__inner" ref={wrapRef as never}>
      <span className="doc-media__frame" ref={frameRef}>
        {mediaEl}
        {(selected || pending) ? null : null}
        <span className="doc-media__grip" data-drag-handle contentEditable={false} aria-label="Drag to move" title="Drag to move" role="img">⠿</span>
        {!isVideo && !(a.alt ?? "").trim() && !pending && a.mediaId ? <span className="doc-media__alt-flag" title="No alt text yet">Alt?</span> : null}
        {pending ? (
          <span className="doc-media__overlay" data-media-ui role="group" aria-label={isVideo ? "Video upload" : "Photo upload"}>
            {pending.status === "uploading" ? (
              <>
                <span className="doc-media__status" role="status">
                  {pending.stage === "processing" ? "Processing…" : pending.stage === "preparing" ? "Preparing…" : `Uploading ${Math.round(pending.fraction * 100)}%`}
                </span>
                <span className="doc-media__bar" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pending.fraction * 100)}>
                  <span style={{ width: `${Math.round(pending.fraction * 100)}%` }} />
                </span>
                <button type="button" className="mt-btn" onClick={() => store.cancel(a.pendingId!)}>Cancel</button>
              </>
            ) : (
              <>
                <span className="doc-media__status doc-media__status--error" role="alert">{pending.error}</span>
                <span className="doc-media__actions">
                  <button type="button" className="mt-btn" onClick={() => store.retry(a.pendingId!)}>Retry</button>
                  <button type="button" className="mt-btn" onClick={() => store.cancel(a.pendingId!)}>{pending.replace ? "Keep original" : "Remove"}</button>
                </span>
              </>
            )}
          </span>
        ) : null}
        {selected && !pending ? (
          <>
            {HANDLES.filter((h) => (h !== "n" && h !== "s") || !a.aspectLocked).map((h) => (
              <span key={h} className={`doc-media__handle doc-media__handle--${h}`} data-media-ui data-handle={h} onPointerDown={onHandleDown(h)} aria-hidden="true" />
            ))}
            {readout ? <span className="doc-media__readout" data-testid="drag-readout">{readout}</span> : null}
          </>
        ) : null}
      </span>
      {showCaption ? (
        <figcaption data-media-ui>
          <input
            className="doc-media__caption" type="text" aria-label="Caption" placeholder="Add a caption" maxLength={600}
            value={a.caption ?? ""}
            onChange={(e) => set({ caption: e.target.value || null })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); editor.commands.focus(); }
              e.stopPropagation();
            }}
          />
        </figcaption>
      ) : null}
      {selected && !pending ? (
        <MediaToolbar
          editor={editor} isVideo={isVideo} attrs={a} set={set} natural={natural}
          rendered={rendered} column={column} anchor={container}
          onReplace={onReplace} onRemove={() => deleteNode()}
        />
      ) : null}
    </NodeViewWrapper>
  );
}
export { MEDIA_MIN_PCT };
