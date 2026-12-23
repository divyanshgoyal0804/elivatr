"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import gsap from "gsap";

/**
 * Entry choreography, display headings and artwork plates only (never reading areas, never forms).
 * - `[data-reveal="lines" | "chars" | "wipe"]`: the heading is revealed once as it enters the viewport, masked, by line / by letter / by a
 *   left-to-right wipe. The variant is chosen per section, so no two neighbouring headings move the same way. When the motion has
 *   finished the original markup is restored (kerning and the DOM are exactly as the server sent them).
 * - `[data-plate]`: artwork plates are uncovered once by one consistent wipe (a lime field retracts); that one is pure CSS keyed on `data-in`.
 * Content is visible by default: nothing is hidden without JS, under reduced motion, or after the 6 s failsafe (see app/layout.tsx).
 */

const wrapWords = (root: HTMLElement) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const words: HTMLElement[] = [];
  nodes.forEach((n) => {
    const parts = (n.nodeValue ?? "").split(/(\s+)/);
    const frag = document.createDocumentFragment();
    parts.forEach((p) => {
      if (!p) return;
      if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); return; }
      const w = document.createElement("span");
      w.className = "rv-w";
      const i = document.createElement("span");
      i.className = "rv-wi";
      i.textContent = p;
      w.appendChild(i);
      frag.appendChild(w);
      words.push(i);
    });
    n.replaceWith(frag);
  });
  return words;
};

const wrapChars = (root: HTMLElement) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const chars: HTMLElement[] = [];
  nodes.forEach((n) => {
    const frag = document.createDocumentFragment();
    [...(n.nodeValue ?? "")].forEach((ch) => {
      if (/\s/.test(ch)) { frag.appendChild(document.createTextNode(ch)); return; }
      const c = document.createElement("span");
      c.className = "rv-c";
      const i = document.createElement("span");
      i.className = "rv-ci";
      i.textContent = ch;
      c.appendChild(i);
      frag.appendChild(c);
      chars.push(i);
    });
    n.replaceWith(frag);
  });
  return chars;
};

function playHeading(el: HTMLElement) {
  const variant = el.dataset.reveal;
  const original = el.innerHTML;
  const done = () => { el.innerHTML = original; el.dataset.in = "true"; };
  if (variant === "wipe") {
    gsap.set(el, { clipPath: "inset(0 100% 0 0)" });
    el.dataset.in = "true";
    gsap.to(el, { clipPath: "inset(0 0% 0 0)", duration: 1.1, ease: "power3.inOut", onComplete: () => gsap.set(el, { clearProps: "clipPath" }) });
    return;
  }
  if (variant === "chars") {
    el.setAttribute("aria-label", (el.textContent ?? "").replace(/\s+/g, " ").trim());
    const chars = wrapChars(el);
    el.querySelectorAll(".rv-c").forEach((c) => c.setAttribute("aria-hidden", "true"));
    gsap.set(chars, { yPercent: 115 });
    el.dataset.in = "true";
    gsap.to(chars, { yPercent: 0, duration: 0.8, ease: "power4.out", stagger: { each: 0.03, from: "start" }, onComplete: () => { el.removeAttribute("aria-label"); done(); } });
    return;
  }
  // lines: words rise out of their own mask, one line after another
  const words = wrapWords(el);
  const tops = [...new Set(words.map((w) => Math.round(w.parentElement!.offsetTop / 4)))].sort((a, b) => a - b);
  gsap.set(words, { yPercent: 115 });
  el.dataset.in = "true";
  words.forEach((w) => {
    const line = tops.indexOf(Math.round(w.parentElement!.offsetTop / 4));
    gsap.to(w, { yPercent: 0, duration: 0.95, ease: "power4.out", delay: line * 0.14 });
  });
  gsap.delayedCall(0.95 + tops.length * 0.14 + 0.1, done);
}

export function Reveals() {
  const pathname = usePathname();
  useEffect(() => {
    (window as unknown as { __rv?: number }).__rv = 1; // tells the failsafe in app/layout.tsx that this script is alive
    const targets = () => [...document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-in]), [data-plate]:not([data-in])")];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      targets().forEach((t) => (t.dataset.in = "true"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          const t = e.target as HTMLElement;
          io.unobserve(t);
          if (t.dataset.in) return;
          if (t.hasAttribute("data-plate")) t.dataset.in = "true";
          else playHeading(t);
        });
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    // let the new page paint first, then observe what it contains
    const id = requestAnimationFrame(() => targets().forEach((t) => io.observe(t)));
    return () => { cancelAnimationFrame(id); io.disconnect(); };
  }, [pathname]);
  return null;
}
