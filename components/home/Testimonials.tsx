"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

export interface TestimonialItem {
  quote: string;
  name: string;
  nameTransform?: string;
  title: string;
  image: { path: string; width: number; height: number; alt: string };
}

export function Testimonials({ heading, items }: { heading: string; items: TestimonialItem[] }) {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState(0);
  const [announce, setAnnounce] = useState("");
  const busy = useRef(false);
  const { contextSafe } = useGSAP({ scope: root });

  const go = contextSafe((dir: 1 | -1) => {
    if (busy.current) return;
    const next = (active + dir + items.length) % items.length;
    const n = items[next];
    if (n) setAnnounce(`${n.quote} ${n.name}, ${n.title}`);
    const slides = stage.current?.querySelectorAll<HTMLElement>(".tm-slide");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!slides || reduce) {
      setActive(next);
      if (bar.current) bar.current.style.transform = `translateX(${next * 100}%)`;
      return;
    }
    busy.current = true;
    const out = slides[active];
    const inn = slides[next];
    if (!out || !inn || !bar.current) {
      setActive(next);
      return;
    }
    const st = stage.current;
    const fromH = st ? st.offsetHeight : 0;
    gsap.set(inn, { visibility: "visible", opacity: 1, clipPath: "inset(100% 0 0 0)", y: 28 * dir });
    const toH = inn.offsetHeight;
    if (st) gsap.fromTo(st, { height: fromH }, { height: toH, duration: 0.5, ease: "power3.inOut" });
    const tl = gsap.timeline({
      defaults: { ease: "power3.inOut" },
      onComplete: () => {
        setActive(next);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            gsap.set([out, inn, stage.current], { clearProps: "all" });
            busy.current = false;
          }),
        );
      },
    });
    tl.to(out, { clipPath: "inset(0 0 100% 0)", y: -28 * dir, duration: 0.42 }, 0)
      .to(inn, { clipPath: "inset(0% 0 0% 0)", y: 0, duration: 0.5 }, 0.2)
      .to(bar.current, { x: `${next * 100}%`, duration: 0.5 }, 0);
  });

  return (
    <section ref={root} className="tm container-site" aria-labelledby="tm-h">
      <hr className="rule" />
      <div className="grid-site">
        <h2 id="tm-h" className="text-subheading col-span-4 md:col-span-3 tm__h">
          {heading}
        </h2>
        <div className="col-span-4 md:col-span-9">
          <div ref={stage} className="tm__stage">
            {items.map((it, i) => (
              <figure key={it.name + i} className="tm-slide" data-active={i === active} aria-hidden={i === active ? undefined : true}>
                <blockquote className="tm-slide__q text-heading">
                  <p>{it.quote}</p>
                </blockquote>
                <figcaption className="tm-slide__who">
                  <Image src={it.image.path} alt="" width={it.image.width} height={it.image.height} sizes="72px" />
                  <span>
                    <span className="tm-slide__name" style={it.nameTransform ? { textTransform: it.nameTransform as "uppercase" } : undefined}>
                      {it.name}
                    </span>
                    <span className="tm-slide__title">{it.title}</span>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
            {announce}
          </div>
          <div className="tm__ctrl">
            <span className="tm__track" aria-hidden="true">
              <span ref={bar} className="tm__bar" style={{ width: `${100 / items.length}%`, transform: `translateX(${active * 100}%)` }} />
            </span>
            <button type="button" className="tm__btn" onClick={() => go(-1)} aria-label="Previous testimonial">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            </button>
            <button type="button" className="tm__btn" onClick={() => go(1)} aria-label="Next testimonial">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            </button>
          </div>
        </div>
      </div>
      <noscript>
        <style>{`.tm__stage{display:block!important}.tm-slide{position:relative!important;visibility:visible!important;opacity:1!important;margin-bottom:2.5rem}.tm__ctrl{display:none!important}`}</style>
      </noscript>
    </section>
  );
}
