"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import "./clients.css";

export interface ClientLogo {
  path: string;
  width: number;
  height: number;
  alt: string;
}

/**
 * Clients: a lime band with the 19 logos on white tiles. With JS and motion allowed it runs as a marquee (second copy
 * is aria-hidden), pausable by button, hover or focus. Otherwise it is a static wrapped wall: nothing moves, nothing is hidden.
 */
export function Clients({ heading, logos }: { heading: string; logos: ClientLogo[] }) {
  const [running, setRunning] = useState(false); // marquee armed (JS + motion allowed)
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setRunning(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const tile = (l: ClientLogo, i: number, hidden = false) => (
    <li key={(hidden ? "c" : "") + l.path + i} className="clients__tile">
      <Image src={l.path} alt={hidden ? "" : l.alt} width={l.width} height={l.height} sizes="14rem" />
    </li>
  );

  return (
    <section className="clients on-lime" aria-labelledby="clients-h">
      <div className="container-site clients__head">
        <h2 id="clients-h" className="display clients__h fit-h">{heading}</h2>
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
        <ul className="clients__list">{logos.map((l, i) => tile(l, i))}</ul>
        {running ? <ul className="clients__list" aria-hidden="true">{logos.map((l, i) => tile(l, i, true))}</ul> : null}
      </div>
    </section>
  );
}
