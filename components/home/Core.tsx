"use client";

import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import "./core.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Words of the statement that carry the lime band (verbatim phrases of the source sentence). */
const PHRASES = ["brand builders", "elevating business growth"];

function tokens(text: string) {
  const marks = PHRASES.map((p) => {
    const i = text.indexOf(p);
    return i < 0 ? ([-1, -1] as const) : ([i, i + p.length] as const);
  });
  let pos = 0;
  return text.split(" ").map((w) => {
    const s = pos;
    const e = pos + w.length;
    pos = e + 1;
    const hit = marks.findIndex(([a, b]) => a >= 0 && s < b && e > a);
    return { w, hit };
  });
}

/** "At Core": one statement, set large on warm white. The lime bands draw in behind the two key phrases as it scrolls. */
export function Core({ label, text, linkLabel, linkHref }: { label: string; text: string; linkLabel: string; linkHref: string }) {
  const root = useRef<HTMLElement>(null);
  const parts = tokens(text);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference) and (min-height: 560px)", () => {
        const marks = gsap.utils.toArray<HTMLElement>(".core-mark");
        gsap.fromTo(
          marks,
          { "--on": 0 },
          {
            "--on": 1,
            ease: "none",
            stagger: { each: 0.12, from: "start" },
            scrollTrigger: { trigger: ".core__text", start: "top 75%", end: "bottom 40%", scrub: 0.4 },
          },
        );
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="core on-bone" aria-labelledby="core-h">
      <div className="container-site core__in">
        <h2 id="core-h" className="display core__h" data-reveal="lines">{label}</h2>
        <p className="core__text">
          {parts.map((t, i) => (
            <span key={i}>
              <span className={t.hit >= 0 ? "core-mark" : undefined}>{t.w}</span>
              {i < parts.length - 1 ? " " : ""}
            </span>
          ))}
        </p>
        <div className="core__cta">
          <Link href={linkHref} className="cta-button cta-button--lg">
            {linkLabel}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </Link>
        </div>
      </div>
    </section>
  );
}
