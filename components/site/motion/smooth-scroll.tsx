"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { registerScroller } from "@/lib/scroll-lock";

gsap.registerPlugin(ScrollTrigger);

/** Anything that scrolls on its own terms: form fields, the article reading area, opted-out regions. */
const PREVENT = "input, textarea, select, [contenteditable], .doc, [data-lenis-prevent]";

/**
 * Lenis smooth scroll on the public site only (mounted by the (site) layout; /admin never loads it).
 * Driven by the GSAP ticker and keeping ScrollTrigger in step. Off under prefers-reduced-motion (live-switchable),
 * and it never touches typing: Lenis only smooths wheel / touch, and the prevent list opts forms and the article out.
 */
export function SmoothScroll() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | null = null;
    let tick: ((time: number) => void) | null = null;

    const start = () => {
      if (lenis) return;
      const l = new Lenis({
        lerp: 0.1,
        smoothWheel: true,
        anchors: true,
        allowNestedScroll: true,
        prevent: (node) => !!node.closest(PREVENT),
      });
      lenis = l;
      l.on("scroll", ScrollTrigger.update);
      tick = (time) => l.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      registerScroller(l);
    };
    const stop = () => {
      if (!lenis) return;
      if (tick) gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      registerScroller(null);
      lenis.destroy();
      lenis = null;
      tick = null;
    };
    const sync = () => (mq.matches ? stop() : start());

    sync();
    mq.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      stop();
    };
  }, []);

  return null;
}
