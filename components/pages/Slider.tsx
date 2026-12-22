"use client";

import Image from "next/image";
import { useRef } from "react";

export interface SlideImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

/** Scroll-snap image strip (native scrolling works without JS; buttons just page it). */
export function Slider({ images }: { images: SlideImage[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };
  const many = images.length > 1;
  return (
    <div className="pg-slider">
      <div ref={ref} className="pg-slider__strip" tabIndex={0} role="group" aria-roledescription="carousel">
        {images.map((m, i) => (
          <div key={m.src + i} className="pg-slider__slide">
            <Image src={m.src} alt={m.alt} width={m.width} height={m.height} sizes="(min-width:1920px) 1840px, 100vw" loading={i === 0 ? undefined : "lazy"} />
          </div>
        ))}
      </div>
      {many ? (
        <>
          <button type="button" className="pg-slider__btn pg-slider__btn--prev" onClick={() => page(-1)} aria-label="Previous image">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          </button>
          <button type="button" className="pg-slider__btn pg-slider__btn--next" onClick={() => page(1)} aria-label="Next image">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          </button>
        </>
      ) : null}
    </div>
  );
}
