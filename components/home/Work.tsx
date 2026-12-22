"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface WorkTile {
  path: string;
  width: number;
  height: number;
  alt: string;
  href: string;
  title: string | null;
}

/** Asymmetric placement on the 12-col grid: [grid-column (md+), aspect, vertical offset]. */
const LAYOUT: { col: string; shape: string; push?: string }[] = [
  { col: "md:col-span-12", shape: "work-t--wide" },
  { col: "md:col-span-7 md:col-start-1", shape: "work-t--land" },
  { col: "md:col-span-4 md:col-start-9", shape: "work-t--port", push: "work-t--push" },
  { col: "md:col-span-9 md:col-start-4", shape: "work-t--land" },
  { col: "md:col-span-5 md:col-start-1", shape: "work-t--port" },
  { col: "md:col-span-6 md:col-start-7", shape: "work-t--land", push: "work-t--push-lg" },
];

export function Work({ heading, tiles }: { heading: string; tiles: WorkTile[] }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference) and (min-height: 560px)", () => {
        gsap.utils.toArray<HTMLElement>(".work-t").forEach((t) => {
          const reveal = t.querySelector(".work-t__reveal");
          const par = t.querySelector(".work-t__par");
          if (!reveal || !par) return;
          // Reveal on its own wrapper; inline styles are cleared afterwards.
          gsap.from(reveal, {
            clipPath: "inset(0% 0% 100% 0%)",
            duration: 1.1,
            ease: "power3.out",
            clearProps: "clipPath",
            scrollTrigger: { trigger: t, start: "top 85%", once: true },
          });
          // Parallax on a separate, oversized wrapper (never on the hovered crop/img).
          gsap.fromTo(
            par,
            { yPercent: -6 },
            {
              yPercent: 6,
              ease: "none",
              scrollTrigger: { trigger: t, start: "top bottom", end: "bottom top", scrub: true },
            },
          );
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="work container-site" aria-labelledby="work-h">
      <hr className="rule" />
      <h2 id="work-h" className="work__h text-display-lg">
        {heading}
      </h2>
      <ul className="work__grid grid-site">
        {tiles.map((t, i) => {
          const l = LAYOUT[i % LAYOUT.length] as (typeof LAYOUT)[number];
          return (
            <li key={t.path + i} className={`work-t col-span-4 ${l.col} ${l.shape} ${l.push ?? ""}`}>
              <Link href={t.href} className="work-t__link">
                <span className="work-t__reveal">
                  <span className="work-t__crop">
                    <span className="work-t__par">
                      <Image
                        src={t.path}
                        alt={t.title ? "" : t.alt}
                        width={t.width}
                        height={t.height}
                        sizes="(min-width: 768px) 70vw, 100vw"
                        className="work-t__img"
                      />
                    </span>
                  </span>
                </span>
                {t.title ? <span className="visually-hidden">{t.title}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
