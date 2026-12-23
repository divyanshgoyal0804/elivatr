"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import "./hero.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface HeroSlide {
  path: string;
  width: number;
  height: number;
  alt: string;
  href?: string;
}

/** The heading is set as four lines (word indexes per line, alternating flush left / flush right); the artwork window follows the first word. */
const LINES = [[0], [1], [2, 3], [4]];
const WINDOW_AFTER = 0;

/** Scroll timeline (0–1): the window opens to the full stage, then each artwork wipes in, with a hold between. */
const OPEN_END = 0.2;
const FIRST_WIPE = 0.28;
/** One wipe per artwork after the first; the last ends exactly at 1, each wipe takes 60% of its segment and the rest is a hold. */
function wipesFor(n: number): [number, number][] {
  if (n < 2) return [];
  const seg = (1 - FIRST_WIPE) / (n - 2 + 0.6);
  return Array.from({ length: n - 1 }, (_, i) => [FIRST_WIPE + i * seg, FIRST_WIPE + i * seg + 0.6 * seg] as [number, number]);
}

const ENHANCED_Q = "(min-height: 620px) and (prefers-reduced-motion: no-preference)";

export function Hero({
  heading,
  subheading,
  ctaLabel,
  ctaHref,
  slides,
}: {
  heading: string;
  subheading: string;
  ctaLabel: string;
  ctaHref: string;
  slides: HeroSlide[];
}) {
  const root = useRef<HTMLElement>(null);
  const stRef = useRef<ScrollTrigger | null>(null);
  const [enhanced, setEnhanced] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(0);
  const words = heading.split(" ");
  const first = slides[0];
  const WIPES = wipesFor(slides.length);

  useGSAP(
    () => {
      const rootEl = root.current;
      if (!rootEl) return;
      const mm = gsap.matchMedia();
      mm.add(ENHANCED_Q, () => {
        const $ = <T extends HTMLElement>(s: string) => rootEl.querySelector<T>(s)!;
        const pin = $(".hero__pin");
        const field = $(".hero__field");
        const stage = $(".hero__stage");
        const layer = $(".hero__slides");
        const win = $(".hero__window");
        const slideEls = Array.from(rootEl.querySelectorAll<HTMLElement>(".hero-slide"));
        setEnhanced(true);

        // Window rect relative to the pin, and the scale at which the full artwork exactly covers it.
        const m = { t: 0, r: 0, b: 0, l: 0, dx: 0, dy: 0, k: 1 };
        const measure = () => {
          const pr = pin.getBoundingClientRect();
          const wr = win.getBoundingClientRect();
          m.t = wr.top - pr.top;
          m.l = wr.left - pr.left;
          m.r = pr.right - wr.right;
          m.b = pr.bottom - wr.bottom;
          m.dx = wr.left + wr.width / 2 - (pr.left + pr.width / 2);
          m.dy = wr.top + wr.height / 2 - (pr.top + pr.height / 2);
          m.k = Math.max(wr.width / pr.width, wr.height / pr.height);
        };
        const open = { p: 0 };
        const apply = () => {
          const q = 1 - open.p;
          stage.style.clipPath = `inset(${m.t * q}px ${m.r * q}px ${m.b * q}px ${m.l * q}px)`;
          const s = 1 - (1 - m.k) * q;
          layer.style.transform = `translate3d(${m.dx * q}px, ${m.dy * q}px, 0) scale(${s})`;
        };
        measure();
        apply();
        stage.dataset.ready = "true";

        const tl = gsap.timeline({ defaults: { ease: "none" } });
        tl.fromTo(open, { p: 0 }, { p: 1, duration: OPEN_END, ease: "power2.inOut", onUpdate: apply }, 0);
        slideEls.slice(1).forEach((el, i) => {
          const [a, b] = WIPES[i] ?? [1, 1];
          tl.fromTo(el, { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: b - a, ease: "power2.inOut" }, a);
        });

        let lastActive = 0;
        let lastExpanded = false;
        const st = ScrollTrigger.create({
          animation: tl,
          trigger: rootEl,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.35,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const p = self.progress;
            let idx = 0;
            WIPES.forEach(([a, b], i) => { if (p >= (a + b) / 2) idx = i + 1; });
            const ex = p > OPEN_END * 0.6;
            if (idx !== lastActive) { lastActive = idx; setActive(idx); }
            if (ex !== lastExpanded) {
              lastExpanded = ex;
              setExpanded(ex);
            }
            field.inert = p > 0.5; // the covered heading and call link are not reachable while the stage is open
          },
        });
        stRef.current = st;

        const onInit = () => { measure(); apply(); };
        ScrollTrigger.addEventListener("refreshInit", onInit);
        let dead = false;
        void document.fonts.ready.then(() => { if (!dead) ScrollTrigger.refresh(); });

        return () => {
          dead = true;
          ScrollTrigger.removeEventListener("refreshInit", onInit);
          st.kill();
          tl.kill();
          stRef.current = null;
          field.inert = false;
          stage.style.clipPath = "";
          layer.style.transform = "";
          delete stage.dataset.ready;
          slideEls.forEach((el) => (el.style.clipPath = ""));
          setEnhanced(false);
          setExpanded(false);
          setActive(0);
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  /** Jump the scroll to the hold of artwork `i` (keyboard / button path through the stage). */
  const goTo = (i: number) => {
    const st = stRef.current;
    if (!st) return;
    const n = (i + slides.length) % slides.length;
    const hold = n === 0 ? OPEN_END + 0.04 : n === WIPES.length ? 0.995 : (WIPES[n - 1]?.[1] ?? 1) + 0.03;
    window.scrollTo({ top: st.start + hold * (st.end - st.start), behavior: "auto" });
  };

  return (
    <section ref={root} className="hero on-lime" aria-labelledby="hero-heading" style={{ "--hero-screens": 1.5 + 1.1 * Math.max(slides.length - 1, 0) } as React.CSSProperties}>
      <div className="hero__pin">
        <div className="hero__field container-site">
          <h1 id="hero-heading" className="display hero__h1">
            {(words.length === 5 ? LINES : [words.map((_, i) => i)]).map((idx, li) => (
              <span key={li} className="hero__line" data-end={li % 2 === 1} data-split={idx.length > 1}>
                {li > 0 ? " " : null}
                {idx.map((i, n) => (
                  <Fragment key={i}>
                    {n > 0 ? " " : null}
                    <span className="hero-w">
                      <span className="hero-wi" style={{ "--i": i } as React.CSSProperties}>{words[i]}</span>
                    </span>
                    {i === WINDOW_AFTER && first ? (
                      <>
                        {" "}
                        <span className="hero__window" aria-hidden="true">
                          <Image src={first.path} alt="" width={first.width} height={first.height} sizes="(min-width: 768px) 30vw, 60vw" loading="lazy" />
                        </span>
                      </>
                    ) : null}
                  </Fragment>
                ))}
              </span>
            ))}
          </h1>
          <div className="hero__foot">
            <p className="hero__sub">{subheading}</p>
            <a className="cta-button cta-button--lg" href={ctaHref} target="_blank" rel="noopener noreferrer">
              {ctaLabel}
            </a>
          </div>
        </div>

        <div className="hero__stage on-black">
          <div className="hero__slides">
            <ul className="hero__list">
              {slides.map((s, i) => {
                const on = !enhanced || i === active;
                return (
                  <li key={s.path} className="hero-slide" aria-hidden={on ? undefined : true}>
                    <Link href={s.href ?? "/work/"} tabIndex={enhanced && !(expanded && i === active) ? -1 : undefined}>
                      <Image src={s.path} alt={s.alt} fill sizes="100vw" priority={i === 0} className="hero-slide__img" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
          {enhanced ? (
            <div className="hero__ctrl" data-show={expanded}>
              <span className="hero__bars" aria-hidden="true">
                {slides.map((s, i) => (
                  <span key={s.path} data-on={i === active} />
                ))}
              </span>
              <button type="button" onClick={() => goTo(active - 1)} aria-label="Previous image" tabIndex={expanded ? undefined : -1}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
              </button>
              <button type="button" onClick={() => goTo(active + 1)} aria-label="Next image" tabIndex={expanded ? undefined : -1}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
