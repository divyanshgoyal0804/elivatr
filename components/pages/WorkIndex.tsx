import Image from "next/image";
import { getFirstHeading, listPages } from "@/lib/content";
import { loadPageByPath } from "@/lib/content/pages";
import { TransitionLink, VtReset } from "./vt";
import "./work-pages.css";

interface Tile {
  text: string;
  path: string;
  width: number;
  height: number;
  href: string;
}

/** Rows alternate: one full-bleed tile, then a pair. Every tile shows its project's own title (verbatim from the project page). */
const FULL = (i: number) => i % 3 === 0;

export function WorkIndex() {
  const page = loadPageByPath("/work/") as unknown as { tiles: Tile[] };
  const pages = listPages();
  return (
    <main id="main" tabIndex={-1} className="wk on-black">
      <h1 className="visually-hidden">{getFirstHeading("work.json") ?? "Work"}</h1>
      <VtReset />
      <ul className="wk-grid grid-site">
        {page.tiles.map((t, i) => {
          const file = pages.find((p) => p.path === t.href)?.file;
          const name = file ? getFirstHeading(file) : null;
          const full = FULL(i);
          return (
            <li key={t.href} className={`wk-w ${full ? "wk-w--full" : ""}`}>
              <TransitionLink href={t.href} className="wk-w__link" aria-label={name ?? undefined} scroll>
                <span className="wk-w__crop" data-vt-source data-plate>
                  <Image src={t.path} alt={t.text} width={t.width} height={t.height} sizes={full ? "100vw" : "(min-width:768px) 50vw, 100vw"} priority={i < 2} />
                </span>
                <span className="wk-w__cap">
                  {name ? <span className="wk-w__title">{name}</span> : null}
                  <span className="wk-w__arrow" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M6 18 18 6M8 6h10v10" stroke="currentColor" strokeWidth="2.5" /></svg>
                  </span>
                </span>
              </TransitionLink>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
