"use client";

import { useEffect, useRef, useState } from "react";

export interface StatItem {
  label: string;
  value: string;
  suffix: string;
}

/** Growth stats: server-renders the final figures (no-JS/reduced motion safe), counts up once when scrolled into view. */
export function Stats({ items }: { items: StatItem[] }) {
  const root = useRef<HTMLDListElement>(null);
  const [t, setT] = useState(1);
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - start) / 1400);
          setT(1 - Math.pow(1 - p, 3));
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        setT(0);
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <dl ref={root} className="pg-stats">
      {items.map((s) => {
        const target = parseFloat(s.value);
        const dec = s.value.includes(".") ? s.value.split(".")[1]!.length : 0;
        const shown = t >= 1 ? s.value : (target * t).toFixed(dec);
        return (
          <div key={s.label} className="pg-stat">
            <dt className="pg-stat__l">{s.label}</dt>
            <dd className="pg-stat__n">
              <span>{shown}</span>
              <span>{s.suffix}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
