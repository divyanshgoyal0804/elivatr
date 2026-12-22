"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface HeroSlide {
  path: string;
  width: number;
  height: number;
  alt: string;
  href?: string;
}

function Words({ text, base = 0 }: { text: string; base?: number }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          <span className="hero-w">
            <span className="hero-wi" style={{ "--i": i + base } as React.CSSProperties}>
              {w}
            </span>
          </span>
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </>
  );
}

export function Hero({
  heading,
  subheading,
  slides,
}: {
  heading: string;
  subheading: string;
  slides: HeroSlide[];
}) {
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);
  const busy = useRef(false);

  useGSAP(
    () => {
      setReady(true);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference) and (min-height: 560px)", () => {
        const f = frame.current;
        if (!f) return;
        const img = f.querySelectorAll<HTMLElement>(".hero-slide img");
        const inset = window.innerWidth < 768 ? 12 : 22;
        gsap.fromTo(
          f,
          { clipPath: `inset(0% ${inset}% 0% ${inset}%)` },
          {
            clipPath: "inset(0% 0% 0% 0%)",
            ease: "none",
            scrollTrigger: { trigger: f, start: "top 88%", end: "top 18%", scrub: 0.4 },
          },
        );
        gsap.fromTo(
          img,
          { scale: 1.18 },
          {
            scale: 1,
            ease: "none",
            scrollTrigger: { trigger: f, start: "top 88%", end: "top 8%", scrub: 0.4 },
          },
        );
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  const go = (dir: 1 | -1) => {
    if (busy.current) return;
    const next = (active + dir + slides.length) % slides.length;
    const el = frame.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduce) {
      setActive(next);
      return;
    }
    const incoming = el.querySelectorAll<HTMLElement>(".hero-slide")[next];
    if (!incoming) return;
    busy.current = true;
    gsap.set(incoming, { zIndex: 2, clipPath: `inset(0 ${dir === 1 ? "0 0 100%" : "100% 0 0"})`, visibility: "visible" });
    gsap.to(incoming, {
      clipPath: "inset(0 0% 0 0%)",
      duration: 0.75,
      ease: "power3.inOut",
      onComplete: () => {
        gsap.set(incoming, { clearProps: "zIndex,clipPath,visibility" });
        setActive(next);
        busy.current = false;
      },
    });
  };

  return (
    <section ref={root} className="hero" aria-labelledby="hero-heading">
      <div className="container-site hero__top grid-site">
        <h1 id="hero-heading" className="hero__h1 text-display-xl col-span-4 md:col-span-12">
          <Words text={heading} />
        </h1>
        <p className="hero__sub text-subheading col-span-4 md:col-span-5 md:col-start-8">
          <span className="hero-w hero-w--block">
            <span className="hero-wi hero-wi--block" style={{ "--i": 7 } as React.CSSProperties}>
              {subheading}
            </span>
          </span>
        </p>
      </div>
      <div className="container-site hero__stage">
        <div ref={frame} className="hero__frame" data-ready={ready}>
          {slides.map((s, i) => (
            <div
              key={s.path}
              className="hero-slide"
              data-active={i === active}
              aria-hidden={i === active ? undefined : true}
            >
              <Link href={s.href ?? "/work/"} tabIndex={i === active ? 0 : -1}>
                <Image
                  src={s.path}
                  alt={s.alt}
                  width={s.width}
                  height={s.height}
                  sizes="100vw"
                  priority={i === 0}
                  className="hero-slide__img"
                />
              </Link>
            </div>
          ))}
          {slides.length > 1 && ready ? (
            <div className="hero__ctrl">
              <button type="button" onClick={() => go(-1)} aria-label="Previous image">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
              </button>
              <button type="button" onClick={() => go(1)} aria-label="Next image">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
