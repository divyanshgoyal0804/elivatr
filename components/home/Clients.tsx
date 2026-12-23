"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import "./clients.css";

export interface ClientLogo {
  path: string;
  width: number;
  height: number;
  alt: string;
}

/**
 * Clients: a lime band with the 19 logos on white tiles. With JS and motion allowed the tiles drift left and wrap
 * around (each tile is repositioned as it leaves, so every logo exists exactly once: no cloned track), pausable by
 * button, hover or focus. Otherwise it is a static wrapped wall: nothing moves, nothing is hidden.
 */
export function Clients({ heading, logos }: { heading: string; logos: ClientLogo[] }) {
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const rail = useRef<HTMLUListElement>(null);
  const hold = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setRunning(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const el = rail.current;
    if (!running || !el) return;
    const tiles = Array.from(el.children) as HTMLElement[];
    let lefts: number[] = [];
    let total = 1;
    let tileW = 1;
    const measure = () => {
      gsap.set(tiles, { x: 0 });
      lefts = tiles.map((t) => t.offsetLeft);
      tileW = tiles[0]?.offsetWidth ?? 1;
      const last = tiles[tiles.length - 1]!;
      total = last.offsetLeft + last.offsetWidth - (tiles[0]?.offsetLeft ?? 0);
    };
    measure();
    let shift = 0;
    const SPEED = 75; // px per second: clearly visible, still readable
    const tick = (_t: number, dt: number) => {
      if (!hold.current) shift = (shift + (SPEED * dt) / 1000) % total;
      tiles.forEach((t, i) => {
        // visible position = original left - shift, wrapped into [-tileW, total - tileW)
        const pos = gsap.utils.wrap(-tileW, total - tileW, lefts[i]! - shift);
        t.style.transform = `translate3d(${pos - lefts[i]!}px,0,0)`;
      });
    };
    gsap.ticker.add(tick);
    const onResize = () => { measure(); };
    window.addEventListener("resize", onResize);
    el.dataset.run = "on";
    return () => {
      gsap.ticker.remove(tick);
      window.removeEventListener("resize", onResize);
      tiles.forEach((t) => (t.style.transform = ""));
      delete el.dataset.run;
    };
  }, [running]);

  useEffect(() => { hold.current = paused; }, [paused]);

  return (
    <section
      className="clients on-lime"
      aria-labelledby="clients-h"
      onMouseEnter={() => (hold.current = true)}
      onMouseLeave={() => (hold.current = paused)}
      onFocus={() => (hold.current = true)}
      onBlur={() => (hold.current = paused)}
    >
      <div className="container-site clients__head">
        <h2 id="clients-h" className="display clients__h fit-h" data-reveal="lines">{heading}</h2>
        {running ? (
          <button type="button" className="clients__pause" onClick={() => setPaused((v) => !v)} aria-label={paused ? "Play" : "Pause"}>
            {paused ? (
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.500z" fill="currentColor" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" /></svg>
            )}
          </button>
        ) : null}
      </div>
      <div className="clients__rail" data-run={running ? (paused ? "paused" : "on") : "off"}>
        <ul ref={rail} className="clients__list">
          {logos.map((l, i) => (
            <li key={l.path + i} className="clients__tile">
              <Image src={l.path} alt={l.alt} width={l.width} height={l.height} sizes="22rem" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
