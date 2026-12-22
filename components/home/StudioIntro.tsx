"use client";

import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Words of the statement that carry the lime band (first phrase, then the second as the band travels on). */
const PHRASE_A = "brand builders";
const PHRASE_B = "elevating business growth";

function splitStatement(text: string) {
  // Returns tokens: {w, phrase: 'a'|'b'|null}
  const tokens: { w: string; p: "a" | "b" | null }[] = [];
  const mark = (needle: string) => {
    const i = text.indexOf(needle);
    return i < 0 ? [-1, -1] : [i, i + needle.length];
  };
  const [a0 = -1, a1 = -1] = mark(PHRASE_A);
  const [b0 = -1, b1 = -1] = mark(PHRASE_B);
  let pos = 0;
  for (const w of text.split(" ")) {
    const s = pos;
    const e = pos + w.length;
    pos = e + 1;
    const inA = a0 >= 0 && s >= a0 && e <= a1;
    const inB = b0 >= 0 && s >= b0 && e <= b1;
    tokens.push({ w, p: inA ? "a" : inB ? "b" : null });
  }
  return tokens;
}

export function StudioIntro({
  label,
  text,
  linkLabel,
  linkHref,
}: {
  label: string;
  text: string;
  linkLabel: string;
  linkHref: string;
}) {
  const root = useRef<HTMLElement>(null);
  const tokens = splitStatement(text);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference) and (min-height: 560px)", () => {
        const a = gsap.utils.toArray<HTMLElement>(".si-a");
        const b = gsap.utils.toArray<HTMLElement>(".si-b");
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: ".si-text",
            start: "top 78%",
            end: "bottom 30%",
            scrub: 0.5,
          },
        });
        gsap.set([...a, ...b], { "--in": 0, "--out": 0 });
        tl.to(a, { "--in": 1, stagger: 0.18, duration: 0.5 }, 0)
          .to(a, { "--out": 1, stagger: 0.18, duration: 0.5 }, 1.1)
          .to(b, { "--in": 1, stagger: 0.18, duration: 0.5 }, 1.1);
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="studio container-site" aria-labelledby="studio-label">
      <hr className="rule" />
      <div className="grid-site studio__grid">
        <h2 id="studio-label" className="studio__label text-subheading col-span-4 md:col-span-3">
          {label}
        </h2>
        <p className="si-text text-display col-span-4 md:col-span-9">
          {tokens.map((t, i) => (
            <span key={i}>
              <span className={t.p ? `si-w si-${t.p}` : undefined}>{t.w}</span>
              {i < tokens.length - 1 ? " " : ""}
            </span>
          ))}
        </p>
        <div className="col-span-4 md:col-span-9 md:col-start-4 studio__cta">
          <Link href={linkHref} className="cta-button cta-button--outline">
            {linkLabel}
          </Link>
        </div>
      </div>
    </section>
  );
}
