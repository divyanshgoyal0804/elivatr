"use client";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export interface ProcessStep {
  number: string;
  title: string;
  text: string;
}

export function Process({ heading, steps }: { heading: string; steps: ProcessStep[] }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference) and (min-width: 768px) and (min-height: 560px)", () => {
        const items = gsap.utils.toArray<HTMLElement>(".proc-step");
        items.forEach((li, i) => {
          const num = li.querySelector<HTMLElement>(".proc-num");
          if (!num) return;
          gsap.set(num, { clipPath: "inset(100% 0% 0% 0%)", yPercent: 18 });
          if (i === 0) li.classList.add("is-active");
          ScrollTrigger.create({
            trigger: li,
            start: "top 62%",
            end: "bottom 62%",
            onToggle: (self) => {
              li.classList.toggle("is-active", self.isActive);
              gsap.to(num, {
                clipPath: self.isActive ? "inset(0% 0% 0% 0%)" : "inset(0% 0% 100% 0%)",
                yPercent: self.isActive ? 0 : -18,
                duration: 0.6,
                ease: "power3.out",
                overwrite: true,
              });
            },
          });
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="proc container-site" aria-labelledby="proc-h">
      <hr className="rule" />
      <h2 id="proc-h" className="proc__h text-subheading">
        {heading}
      </h2>
      <ol className="proc__list">
        {steps.map((s) => (
          <li key={s.number} className="proc-step grid-site">
            <span className="proc-num col-span-4 md:col-span-6" aria-hidden="true">
              {s.number}
            </span>
            <div className="proc-body col-span-4 md:col-span-5 md:col-start-8">
              <h3 className="text-display">{s.title}</h3>
              <p className="text-lead">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
