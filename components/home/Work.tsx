"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import "./work.css";

gsap.registerPlugin(useGSAP);

export interface WorkTile {
  path: string;
  width: number;
  height: number;
  alt: string;
  href: string;
  title: string | null;
  keepAlt?: boolean;
}

const FINE = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

/**
 * Work: large rows on near-black. Each row is one project: its title at display scale (verbatim from the project page), linked.
 * On a fine pointer the row's artwork appears and follows the cursor; on touch and under reduced motion the same image
 * simply sits in the row (one <img> per project either way, so nothing repeats).
 */
export function Work({ heading, tiles }: { heading: string; tiles: WorkTile[] }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const rootEl = root.current;
      if (!rootEl) return;
      const mm = gsap.matchMedia();
      mm.add(FINE, () => {
        rootEl.dataset.follow = "true";
        const cleanups: (() => void)[] = [];
        rootEl.querySelectorAll<HTMLElement>(".work-row").forEach((row) => {
          const fig = row.querySelector<HTMLElement>(".work-row__img");
          if (!fig) return;
          const x = gsap.quickTo(fig, "x", { duration: 0.6, ease: "power3" });
          const y = gsap.quickTo(fig, "y", { duration: 0.6, ease: "power3" });
          const place = (cx: number, cy: number) => {
            const r = row.getBoundingClientRect();
            x(cx - r.left - fig.offsetWidth / 2);
            y(cy - r.top - fig.offsetHeight / 2);
          };
          const enter = (e: PointerEvent) => {
            const r = row.getBoundingClientRect();
            gsap.set(fig, { x: e.clientX - r.left - fig.offsetWidth / 2, y: e.clientY - r.top - fig.offsetHeight / 2 });
            row.dataset.hover = "true";
          };
          const move = (e: PointerEvent) => place(e.clientX, e.clientY);
          const leave = () => { delete row.dataset.hover; };
          // keyboard: park the artwork at the right end of the row while its link has focus
          const focus = () => {
            const r = row.getBoundingClientRect();
            gsap.set(fig, { x: r.width - fig.offsetWidth - 24, y: (r.height - fig.offsetHeight) / 2 });
            row.dataset.hover = "true";
          };
          const link = row.querySelector("a")!;
          row.addEventListener("pointerenter", enter);
          row.addEventListener("pointermove", move);
          row.addEventListener("pointerleave", leave);
          link.addEventListener("focus", focus);
          link.addEventListener("blur", leave);
          cleanups.push(() => {
            row.removeEventListener("pointerenter", enter);
            row.removeEventListener("pointermove", move);
            row.removeEventListener("pointerleave", leave);
            link.removeEventListener("focus", focus);
            link.removeEventListener("blur", leave);
            delete row.dataset.hover;
            gsap.set(fig, { clearProps: "all" });
          });
        });
        return () => {
          cleanups.forEach((c) => c());
          delete rootEl.dataset.follow;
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
        <ul className="work__rows">
          {tiles.map((t, i) => (
            <li key={t.path + i} className="work-row">
              <Link href={t.href} className="work-row__link">
                <span className="work-row__title display">{t.title ?? t.alt}</span>
                <span className="work-row__arrow" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="28" height="28" fill="none"><path d="M6 18 18 6M8 6h10v10" stroke="currentColor" strokeWidth="2.5" /></svg>
                </span>
              </Link>
              <figure className="work-row__img" aria-hidden={t.title && !t.keepAlt ? true : undefined}>
                <Image
                  src={t.path}
                  alt={t.title && !t.keepAlt ? "" : t.alt}
                  width={t.width}
                  height={t.height}
                  sizes="(min-width: 1024px) 28vw, 100vw"
                  loading={i < 2 ? "eager" : undefined}
                />
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
