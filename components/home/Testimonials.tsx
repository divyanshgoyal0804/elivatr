"use client";

import Image from "next/image";
import { useId, useState } from "react";
import "./testimonials.css";

export interface TestimonialItem {
  quote: string;
  name: string;
  nameTransform?: string;
  title: string;
  image: { path: string; width: number; height: number; alt: string };
}

/**
 * Testimonials: one large quote at a time on ink, photo beside it. All slides share one grid cell, so the stage is as
 * tall as the longest quote and nothing moves when they change. Buttons, arrow keys and the position marks all work from
 * the keyboard. Without JS every quote is listed in reading order.
 */
export function Testimonials({ heading, items }: { heading: string; items: TestimonialItem[] }) {
  const [active, setActive] = useState(0);
  const [announce, setAnnounce] = useState("");
  const regionId = useId();

  const go = (to: number) => {
    const next = (to + items.length) % items.length;
    const n = items[next];
    setActive(next);
    if (n) setAnnounce(`${n.quote} ${n.name}, ${n.title}`);
  };

  return (
    <section className="tm on-ink" aria-labelledby="tm-h">
      <div className="container-site">
        <h2 id="tm-h" className="display tm__h fit-h">{heading}</h2>
        <div
          id={regionId}
          className="tm__region"
          role="group"
          aria-roledescription="carousel"
          aria-label={heading}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") { e.preventDefault(); go(active + 1); }
            else if (e.key === "ArrowLeft") { e.preventDefault(); go(active - 1); }
          }}
        >
          <div className="tm__stage">
            {items.map((it, i) => (
              <figure key={it.name + i} className="tm-slide" data-active={i === active} aria-hidden={i === active ? undefined : true}>
                <Image className="tm-slide__photo" src={it.image.path} alt="" width={it.image.width} height={it.image.height} sizes="10rem" />
                <blockquote className="tm-slide__q">
                  <p>{it.quote}</p>
                </blockquote>
                <figcaption className="tm-slide__who">
                  <span className="tm-slide__name" style={it.nameTransform ? { textTransform: it.nameTransform as "uppercase" } : undefined}>
                    {it.name}
                  </span>
                  <span className="tm-slide__title">{it.title}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announce}</div>
          <div className="tm__ctrl">
            <span className="tm__marks" aria-hidden="true">
              {items.map((it, i) => (
                <span key={it.name + i} data-on={i === active} />
              ))}
            </span>
            <button type="button" className="tm__btn" onClick={() => go(active - 1)} aria-label="Previous testimonial">
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
            </button>
            <button type="button" className="tm__btn" onClick={() => go(active + 1)} aria-label="Next testimonial">
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
