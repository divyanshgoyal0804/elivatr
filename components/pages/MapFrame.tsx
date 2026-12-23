"use client";

import { useEffect, useRef } from "react";

/**
 * Third-party map embed. Once keyboard focus moves into a cross-origin iframe the browser reports neither :focus nor
 * :focus-within on the page, so no CSS can show where focus is. The parent window blurs at that moment while the iframe is
 * `document.activeElement`: mirror that into a data attribute the stylesheet can draw a focus ring from.
 */
export function MapFrame({ src, title }: { src: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sync = () => wrap.current?.toggleAttribute("data-focus", document.activeElement === frame.current);
    const onBlur = () => requestAnimationFrame(sync);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", sync);
    document.addEventListener("focusin", sync);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", sync);
      document.removeEventListener("focusin", sync);
    };
  }, []);
  // "Open in maps": the place name is carried in the embed's own source (!2s…), so the link is derived from the same map source.
  const place = /!2s([^!]+)/.exec(src)?.[1];
  const openHref = place ? `https://www.google.com/maps/search/?api=1&query=${place}` : src;
  return (
    <div ref={wrap} className="pg-map__frame">
      {/* Sits underneath the iframe and stays visible until the map paints (offline, blocked, or not yet scrolled into view). */}
      <div className="pg-map__fb on-lime">
        <span className="pg-map__pin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21z" stroke="currentColor" strokeWidth="2.25" /><circle cx="12" cy="9.5" r="2.5" fill="currentColor" /></svg>
        </span>
        <p className="pg-map__addr display">{title}</p>
        <a className="pg-map__open" href={openHref} target="_blank" rel="noopener noreferrer" aria-label="Open in maps">
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" aria-hidden="true"><path d="M6 18 18 6M8 6h10v10" stroke="currentColor" strokeWidth="2.5" /></svg>
        </a>
      </div>
      <iframe ref={frame} src={src} title={title} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
    </div>
  );
}
