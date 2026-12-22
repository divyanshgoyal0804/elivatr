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
  return (
    <div ref={wrap} className="pg-map__frame">
      <iframe ref={frame} src={src} title={title} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
    </div>
  );
}
