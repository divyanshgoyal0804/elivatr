"use client";

import { useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { ServicePanel } from "@/lib/content";
import "./services-stage.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);
ScrollTrigger.config({ ignoreMobileResize: true });

const DESKTOP_Q =
  "(min-width: 1024px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)";
const PHONE_Q =
  "(max-width: 1023.98px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)";
/** Original: panels travel 1.186px per scrolled px. */
const PX_PER_SCROLL = 1.19;
/** Word timeline in progress units: cascade-in, fill sweep (R→L), trim (R→L), lift-out. */
const T = { rise: 0.08, fillEnd: 0.38, trimEnd: 0.8 };
/** The pin releases while this share of the viewport width of the last panel is still on screen, so the lift-out
 *  overlaps the last panel's exit and no pinned frame is ever empty; the stage then scrolls away with that panel in it. */
const TAIL_VW = 0.2;

const NOSCRIPT_CSS = `.svc .svc__stage{height:auto!important;overflow:visible!important}
.svc .svc__word-wrap{position:relative!important;inset:auto!important;top:auto!important;height:auto!important;padding:clamp(2.5rem,6vw,5rem) var(--gutter) 2rem!important;display:grid!important}
.svc .svc__layer{color:var(--ink)!important;-webkit-text-stroke:0!important;font-size:clamp(4rem,17vw,16rem)!important}
.svc .svc__layer--fill,.svc .svc__edge{display:none!important}
.svc .svc__track{position:static!important;transform:none!important;display:grid!important;width:auto!important;height:auto!important;margin:0!important;padding:0 var(--gutter) var(--gutter)!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))!important}
.svc .svc-panel{width:auto!important;align-self:stretch!important}`;

function Chars({ text }: { text: string }) {
  return (
    <>
      {[...text].map((c, i) => (
        <span key={i} className="svc__char" aria-hidden="true">
          {c}
        </span>
      ))}
    </>
  );
}

export function ServicesStage({ heading, panels }: { heading: string; panels: ServicePanel[] }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const rootEl = rootRef.current;
      if (!rootEl) return;
      const root: HTMLDivElement = rootEl;
      const mm = gsap.matchMedia();

      mm.add({ desktop: DESKTOP_Q, phone: PHONE_Q }, (ctx) => {
        const isDesktop = !!ctx.conditions?.desktop;
        const rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize);
        if (rootFont > 20) {
          // large text: keep the plain stacked list
          root.dataset.mode = "static";
          return () => {
            delete root.dataset.mode;
          };
        }

        const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
        const stage = $<HTMLElement>(".svc__stage");
        const wrap = $<HTMLElement>(".svc__word-wrap");
        const outline = $<HTMLElement>(".svc__layer--outline");
        const fill = $<HTMLElement>(".svc__layer--fill");
        const edge = $<HTMLElement>(".svc__edge");
        const track = $<HTMLElement>(".svc__track");
        const items = Array.from(root.querySelectorAll<HTMLElement>(".svc-panel"));
        const cards = items.map((li) => li.querySelector<HTMLElement>(".svc-panel__card")!);
        const chars = [
          ...Array.from(outline.querySelectorAll<HTMLElement>(".svc__char")),
          ...Array.from(fill.querySelectorAll<HTMLElement>(".svc__char")),
        ];
        const nChars = chars.length / 2;
        const header = document.querySelector<HTMLElement>(".site-header");

        root.dataset.enhanced = isDesktop ? "desktop" : "phone";

        // ---- measurements (re-run on every refresh, after fonts load) ----
        const m = {
          fs: 100,
          wordL: 0,
          wordT: 0,
          wordW: 1,
          wordH: 1,
          offs: [] as number[],
          widths: [] as number[],
        };
        const viewW = () => stage.clientWidth;
        const trackW = () => track.scrollWidth;
        const stageH = () => stage.clientHeight;
        const travel = () => viewW() + trackW() - Math.round(TAIL_VW * viewW());

        const fit = () => {
          const hh = header ? header.offsetHeight : 68;
          root.style.setProperty("--svc-hh", `${hh}px`);
          const target = (isDesktop ? 0.84 : 0.9) * viewW();
          wrap.style.setProperty("--svc-fs", "100px");
          const w100 = outline.getBoundingClientRect().width || 1;
          m.fs = (100 * target) / w100;
          wrap.style.setProperty("--svc-fs", `${m.fs}px`);
          const wr = wrap.getBoundingClientRect();
          const r = outline.getBoundingClientRect();
          m.wordL = r.left - wr.left;
          m.wordW = r.width;
          // vertical ink bounds of the word (canvas metrics) so the red edge spans the glyphs, not the line box
          m.wordT = r.top - wr.top;
          m.wordH = r.height;
          try {
            const cs = getComputedStyle(outline);
            const c2 = document.createElement("canvas").getContext("2d");
            if (c2) {
              c2.font = `${cs.fontWeight} ${m.fs}px ${cs.fontFamily}`;
              const mt = c2.measureText(heading);
              const half = (r.height - (mt.fontBoundingBoxAscent + mt.fontBoundingBoxDescent)) / 2;
              const base = r.top - wr.top + half + mt.fontBoundingBoxAscent;
              m.wordT = base - mt.actualBoundingBoxAscent - 0.02 * m.fs;
              m.wordH = mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent + 0.04 * m.fs;
            }
          } catch {
            /* keep line-box bounds */
          }
          m.offs = items.map((li) => li.offsetLeft);
          m.widths = items.map((li) => li.offsetWidth);
          edge.style.height = `${m.wordH}px`;
          sizeSpacer();
        };
        // Desktop pin = CSS `position: sticky` inside a spacer we size ourselves (stage height + scroll length). A JS pin
        // (position: fixed swap) shifts the stage by the frame's scroll overshoot, which Chrome reports as a layout shift.
        let spacer: HTMLElement | null = null;
        const scrollLen = () => Math.round(travel() / PX_PER_SCROLL);
        const sizeSpacer = () => {
          if (spacer) spacer.style.height = `${stageH() + scrollLen()}px`;
        };
        fit();

        // ---- mask state, driven by the master timeline ----
        const mask = { l: 100, r: 0 };
        const applyMask = () => {
          fill.style.clipPath = `inset(-60% ${mask.r}% -60% ${mask.l}%)`;
          let x: number | null = null;
          if (mask.r < 0.3 && mask.l > 0.3 && mask.l < 99.7) x = (mask.l / 100) * m.wordW;
          else if (mask.r > 0.3 && mask.r < 99.7) x = ((100 - mask.r) / 100) * m.wordW;
          if (x === null) edge.style.opacity = "0";
          else {
            edge.style.opacity = "1";
            edge.style.transform = `translate3d(${m.wordL + x - 1.5}px, ${m.wordT}px, 0)`;
          }
        };

        const tl = gsap.timeline({ defaults: { ease: "none" } });
        const stepY = () => 0.35 * m.fs;
        // 1) letters rise from a diagonal cascade into the row
        tl.fromTo(
          chars,
          { y: (i: number) => (i % nChars) * stepY() },
          {
            y: 0,
            duration: T.rise,
            ease: "power3.out",
            stagger: { each: 0.0035, from: "start" },
            immediateRender: true,
          },
          0,
        );
        // 2) solid fill sweeps in right → left
        tl.fromTo(
          mask,
          { l: 100 },
          { l: 0, duration: T.fillEnd - T.rise, onUpdate: applyMask },
          T.rise,
        );
        // 3) fill trimmed from the right, band travels right → left with the panels
        tl.fromTo(
          mask,
          { r: 0 },
          { r: 100, duration: T.trimEnd - T.fillEnd, onUpdate: applyMask, immediateRender: false },
          T.fillEnd,
        );
        // 4) letters lift out (overlaps the last panel's exit; ends exactly when the pin releases)
        tl.fromTo(
          chars,
          { y: 0 },
          {
            y: (i: number) => -((i % nChars) * 0.3 * m.fs + 0.55 * stageH() + 0.4 * m.fs),
            duration: 1 - T.trimEnd,
            ease: "power2.in",
            immediateRender: false,
          },
          T.trimEnd,
        );

        let st: ScrollTrigger;
        let focusIdx = -1;
        const setFocus = (i: number) => {
          if (i === focusIdx) return;
          focusIdx = i;
          items.forEach((li, k) => li.classList.toggle("is-focus", k === i));
        };

        if (isDesktop) {
          // panels travel linearly; first panel's left edge starts at the viewport's right edge
          tl.fromTo(
            track,
            { x: () => viewW() },
            { x: () => viewW() - travel(), duration: 1, immediateRender: true },
            0,
          );
          const headerH = () => (header ? header.offsetHeight : 68);
          spacer = document.createElement("div");
          spacer.className = "pin-spacer svc__pin";
          stage.parentNode!.insertBefore(spacer, stage);
          spacer.appendChild(stage);
          sizeSpacer();
          const unwrap = () => {
            if (!spacer) return;
            spacer.parentNode?.insertBefore(stage, spacer);
            spacer.remove();
            spacer = null;
          };
          st = ScrollTrigger.create({
            animation: tl,
            trigger: spacer,
            start: () => `top ${headerH()}px`,
            end: () => `+=${scrollLen()}`,
            scrub: true,
            invalidateOnRefresh: true,
            onRefresh: () => applyMask(),
            onUpdate: (self) => {
              const x = viewW() - self.progress * travel();
              let best = -1;
              let bestD = Infinity;
              const c = viewW() / 2;
              items.forEach((_, i) => {
                const cx = x + (m.offs[i] ?? 0) + (m.widths[i] ?? 0) / 2;
                const d = Math.abs(cx - c);
                if (d < bestD && cx > 0 && cx < viewW()) {
                  bestD = d;
                  best = i;
                }
              });
              setFocus(best);
            },
          });

          // velocity-driven apparent size change (scale of each panel, text stays put inside)
          let last = 1;
          const tick = () => {
            const v = st.isActive ? Math.abs(st.getVelocity()) : 0;
            const target = Math.max(0.9, 1 - 0.1 * (1 - Math.exp(-v / 350)));
            const q = Math.round(target * 200) / 200;
            if (q !== last) {
              last = q;
              gsap.to(cards, { scale: q, duration: 0.5, ease: "power1.out", overwrite: "auto" });
            }
          };
          gsap.ticker.add(tick);

          // keyboard: a focused panel link must never be offscreen
          const onFocusIn = (e: FocusEvent) => {
            const li = (e.target as Element).closest<HTMLElement>(".svc-panel");
            if (!li) return;
            const i = items.indexOf(li);
            const r = li.getBoundingClientRect();
            const vw = document.documentElement.clientWidth;
            if (r.left >= 0 && r.right <= vw) return;
            const p = Math.min(
              1,
              Math.max(0, (viewW() / 2 + (m.offs[i] ?? 0) + (m.widths[i] ?? 0) / 2) / travel()),
            );
            window.scrollTo({ top: st.start + p * (st.end - st.start), behavior: "instant" });
          };
          track.addEventListener("focusin", onFocusIn);
          const unfocus = () => track.removeEventListener("focusin", onFocusIn);

          return finish(() => {
            gsap.ticker.remove(tick);
            unfocus();
            gsap.killTweensOf(cards);
            gsap.set(cards, { clearProps: "scale,transform" });
            unwrap();
          });
        }

        // phone / tablet: word sticky, panels pass in normal flow; mask driven by section progress
        st = ScrollTrigger.create({
          animation: tl,
          trigger: stage,
          start: () => `top ${header ? header.offsetHeight : 68}px`,
          end: () => `bottom bottom`,
          scrub: true,
          invalidateOnRefresh: true,
          onRefresh: () => applyMask(),
        });
        const focusTriggers = items.map((li, i) =>
          ScrollTrigger.create({
            trigger: li,
            start: "center 56%",
            end: "center 44%",
            onToggle: (s) => (s.isActive ? setFocus(i) : focusIdx === i && setFocus(-1)),
          }),
        );
        return finish(() => focusTriggers.forEach((f) => f.kill()));

        function finish(extra: () => void) {
          const onFit = () => fit();
          ScrollTrigger.addEventListener("refreshInit", onFit);
          let dead = false;
          void document.fonts.ready.then(() => {
            if (!dead) ScrollTrigger.refresh();
          });
          let t: number | undefined;
          const onOrient = () => {
            window.clearTimeout(t);
            t = window.setTimeout(() => ScrollTrigger.refresh(), 200);
          };
          window.addEventListener("orientationchange", onOrient);
          return () => {
            dead = true;
            window.clearTimeout(t);
            window.removeEventListener("orientationchange", onOrient);
            ScrollTrigger.removeEventListener("refreshInit", onFit);
            extra();
            st.kill(true);
            tl.kill();
            fill.style.clipPath = "";
            edge.style.cssText = "";
            root.style.removeProperty("--svc-hh");
            wrap.style.removeProperty("--svc-fs");
            items.forEach((li) => li.classList.remove("is-focus"));
            delete root.dataset.enhanced;
          };
        }
      });

      return () => mm.revert();
    },
    { scope: rootRef },
  );

  return (
    <div ref={rootRef} className="svc__root">
      <noscript>
        <style>{NOSCRIPT_CSS}</style>
      </noscript>
      <div className="svc__stage">
        <div className="svc__word-wrap">
          <h2 id="services-heading" className="svc__layer svc__layer--outline" aria-label={heading}>
            <Chars text={heading} />
          </h2>
          <div className="svc__layer svc__layer--fill" aria-hidden="true">
            <Chars text={heading} />
          </div>
          <span className="svc__edge" aria-hidden="true" />
        </div>
        <ul className="svc__track">
          {panels.map((p) => (
            <li key={p.number} className="svc-panel">
              <article className="svc-panel__card">
                <p className="svc-panel__num">{p.number}</p>
                <h3 className="svc-panel__title">
                  <Link href={p.href} className="svc-panel__link">
                    {p.title}
                  </Link>
                </h3>
                <p className="svc-panel__text">{p.description}</p>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
