"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import "./work.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface WorkTile {
  path: string;
  width: number;
  height: number;
  alt: string;
  href: string;
  title: string | null;
  keepAlt?: boolean;
}

/** Asymmetric placement on the 12-col grid (md+): column, frame shape, vertical offset. */
const LAYOUT: { col: string; shape: string; push?: string }[] = [
  { col: "md:col-span-9 md:col-start-1", shape: "work-t--wide" },
  { col: "md:col-span-4 md:col-start-9", shape: "work-t--port", push: "work-t--push" },
  { col: "md:col-span-5 md:col-start-1", shape: "work-t--port" },
  { col: "md:col-span-7 md:col-start-6", shape: "work-t--land", push: "work-t--push-lg" },
  { col: "md:col-span-12 md:col-start-1", shape: "work-t--cine" },
  { col: "md:col-span-8 md:col-start-3", shape: "work-t--land" },
];

const FINE = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

/**
 * Work: large, asymmetric artwork on near-black. On a fine pointer the artwork pans with the cursor inside its frame
 * and a lime puck follows the pointer; elsewhere the artwork rests. The titles are the links' accessible names.
 */
export function Work({ heading, tiles }: { heading: string; tiles: WorkTile[] }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const rootEl = root.current;
      if (!rootEl) return;
      const mm = gsap.matchMedia();

      // reveal on entry (from a visible default: the CSS hides frames only while this effect is armed)
      mm.add("(prefers-reduced-motion: no-preference) and (min-height: 560px)", () => {
        const frames = gsap.utils.toArray<HTMLElement>(".work-t__frame", rootEl);
        const io = new IntersectionObserver(
          (es) => es.forEach((e) => { if (e.isIntersecting) { (e.target as HTMLElement).dataset.in = "true"; io.unobserve(e.target); } }),
          { rootMargin: "0px 0px -12% 0px" },
        );
        frames.forEach((f) => io.observe(f));
        rootEl.dataset.reveal = "armed";
        return () => { io.disconnect(); delete rootEl.dataset.reveal; frames.forEach((f) => delete f.dataset.in); };
      });

      // cursor-following: puck + pan
      mm.add(FINE, () => {
        const puck = rootEl.querySelector<HTMLElement>(".work__puck")!;
        const px = gsap.quickTo(puck, "x", { duration: 0.5, ease: "power3" });
        const py = gsap.quickTo(puck, "y", { duration: 0.5, ease: "power3" });
        const cleanups: (() => void)[] = [];
        rootEl.querySelectorAll<HTMLElement>(".work-t__link").forEach((link) => {
          const img = link.querySelector<HTMLElement>(".work-t__img")!;
          const fx = gsap.quickTo(img, "xPercent", { duration: 0.9, ease: "power3" });
          const fy = gsap.quickTo(img, "yPercent", { duration: 0.9, ease: "power3" });
          const move = (e: PointerEvent) => {
            const r = link.getBoundingClientRect();
            px(e.clientX);
            py(e.clientY);
            fx(-((e.clientX - r.left) / r.width - 0.5) * 8); // the artwork leans toward the cursor
            fy(-((e.clientY - r.top) / r.height - 0.5) * 8);
          };
          const enter = (e: PointerEvent) => {
            gsap.set(puck, { x: e.clientX, y: e.clientY });
            puck.dataset.on = "true";
            link.dataset.hover = "true";
          };
          const leave = () => {
            puck.dataset.on = "false";
            delete link.dataset.hover;
            fx(0);
            fy(0);
          };
          link.addEventListener("pointerenter", enter);
          link.addEventListener("pointermove", move);
          link.addEventListener("pointerleave", leave);
          cleanups.push(() => {
            link.removeEventListener("pointerenter", enter);
            link.removeEventListener("pointermove", move);
            link.removeEventListener("pointerleave", leave);
          });
        });
        return () => {
          cleanups.forEach((c) => c());
          puck.dataset.on = "false";
          gsap.set(rootEl.querySelectorAll(".work-t__img"), { clearProps: "all" });
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="work on-black" aria-labelledby="work-h">
      <div className="container-site">
        <h2 id="work-h" className="display work__h fit-h">{heading}</h2>
        <ul className="work__grid grid-site">
          {tiles.map((t, i) => {
            const l = LAYOUT[i % LAYOUT.length] as (typeof LAYOUT)[number];
            return (
              <li key={t.path + i} className={`work-t col-span-4 ${l.col} ${l.shape} ${l.push ?? ""}`}>
                <Link href={t.href} className="work-t__link">
                  <span className="work-t__frame">
                    <span className="work-t__zoom">
                      <Image
                        src={t.path}
                        alt={t.title && !t.keepAlt ? "" : t.alt}
                        width={t.width}
                        height={t.height}
                        sizes="(min-width: 768px) 75vw, 100vw"
                        className="work-t__img"
                      />
                    </span>
                  </span>
                  {t.title ? <span className="visually-hidden">{t.title}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <span className="work__puck" data-on="false" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none"><path d="M6 18 18 6M8 6h10v10" stroke="currentColor" strokeWidth="2.5" /></svg>
      </span>
    </section>
  );
}
