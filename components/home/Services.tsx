"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { ServicePanel } from "@/lib/content";
import "./services.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Same query as the CSS: full-viewport sticky panels only with room to show them and motion allowed. */
const STACK_Q = "(min-height: 700px) and (prefers-reduced-motion: no-preference)";

/**
 * Services: a scroll stack. Each panel is a full viewport (lime, ink alternating) with a giant numeral, and slides
 * over the one before it. The stacking itself is CSS `position: sticky` (works with no JS); GSAP adds depth:
 * the covered panel recedes and each numeral settles into place.
 */
type Panel = ServicePanel & { art?: { path: string; width: number; height: number; bg?: [string, string] } | null };

export function Services({ heading, panels }: { heading: string; panels: Panel[] }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const rootEl = root.current;
      if (!rootEl) return;
      const mm = gsap.matchMedia();
      mm.add(STACK_Q, () => {
        rootEl.dataset.enhanced = "stack";
        const items = gsap.utils.toArray<HTMLElement>(".svc-panel", rootEl);
        const heads = items; // the heading block above the stack is ordinary flow; only the panels stack
        const triggers: ScrollTrigger[] = [];
        const tweens: gsap.core.Tween[] = [];
        heads.forEach((el, i) => {
          const inner = el.querySelector<HTMLElement>(".svc__in");
          const next = heads[i + 1];
          if (inner && next) {
            // the panel being covered recedes as the next one rises over it
            const tw = gsap.to(inner, {
              scale: 0.9, opacity: 0.35, ease: "none",
              scrollTrigger: { trigger: next, start: "top bottom", end: "top top", scrub: true },
            });
            tweens.push(tw);
          }
          const num = el.querySelector<HTMLElement>(".svc-panel__num");
          if (num) {
            const tw = gsap.fromTo(
              num,
              { yPercent: 22 },
              { yPercent: 0, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "top top", scrub: true } },
            );
            tweens.push(tw);
          }
        });
        // Keyboard: a sticky panel that is already "on screen" can be covered by the ones stacked above it (Shift+Tab backwards).
        // When a link inside a covered panel takes focus, bring that panel's own slot to the top so the focus ring is visible.
        const onFocusIn = (e: FocusEvent) => {
          const target = e.target as HTMLElement;
          const k = heads.findIndex((el) => el.contains(target));
          if (k < 0) return;
          const r = target.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (hit && target.contains(hit)) return; // already on top
          const headH = rootEl.querySelector<HTMLElement>(".svc-head")!.offsetHeight;
          const slot = rootEl.getBoundingClientRect().top + window.scrollY + headH + k * heads[0]!.offsetHeight;
          window.scrollTo({ top: slot, behavior: "auto" });
        };
        rootEl.addEventListener("focusin", onFocusIn);
        let dead = false;
        void document.fonts.ready.then(() => { if (!dead) ScrollTrigger.refresh(); });
        return () => {
          dead = true;
          rootEl.removeEventListener("focusin", onFocusIn);
          triggers.forEach((t) => t.kill());
          tweens.forEach((t) => { t.scrollTrigger?.kill(); t.kill(); });
          gsap.set(rootEl.querySelectorAll(".svc__in, .svc-panel__num"), { clearProps: "all" });
          delete rootEl.dataset.enhanced;
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <div ref={root} className="svc__root">
      <div className="svc-head on-ink">
        <div className="container-site">
          <h2 id="services-heading" className="display svc-head__h fit-h" data-reveal="chars">{heading}</h2>
        </div>
      </div>
      {panels.map((p, i) => (
        <article key={p.number} className={`svc-panel ${i % 2 === 0 ? "on-lime" : "on-ink"}`}>
          {p.art ? (
            <div className={`svc-panel__art${p.href === "/brand-identity/" ? "" : " svc-panel__art--feather"}`} style={p.art.bg ? ({ "--art-top": p.art.bg[0], "--art-bot": p.art.bg[1] } as React.CSSProperties) : undefined}>
              <Image src={p.art.path} alt="" width={p.art.width} height={p.art.height} sizes="(min-width: 900px) 50vw, 100vw" />
            </div>
          ) : null}
          <div className="svc__in container-site">
            <p className="svc-panel__num display">{p.number}</p>
            <div className="svc-panel__body">
              <h3 className="svc-panel__title display">
                <Link href={p.href} className="svc-panel__link">
                  {p.title}
                  <span className="svc-panel__arrow" aria-hidden="true">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.5" /></svg>
                  </span>
                </Link>
              </h3>
              <p className="svc-panel__text">{p.description}</p>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
