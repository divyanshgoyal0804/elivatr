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

/** Asymmetric 12-column rhythm on near-black: full-bleed, offset pair, … The artwork gets the space; the live page has no captions. */
const LAYOUT = [
  { col: "md:col-span-12 wk-w--bleed", shape: "wk-w--wide" },
  { col: "md:col-span-7 md:col-start-1", shape: "wk-w--land" },
  { col: "md:col-span-5 md:col-start-8", shape: "wk-w--port wk-w--push" },
  { col: "md:col-span-8 md:col-start-3", shape: "wk-w--land" },
  { col: "md:col-span-12 wk-w--bleed", shape: "wk-w--wide" },
  { col: "md:col-span-6 md:col-start-7", shape: "wk-w--land" },
] as const;

export function WorkIndex() {
  const page = loadPageByPath("/work/") as unknown as { tiles: Tile[] };
  const pages = listPages();
  return (
    <main id="main" tabIndex={-1} className="wk on-black">
      <h1 className="visually-hidden">{getFirstHeading("work.json") ?? "Work"}</h1>
      <VtReset />
      <ul className="wk-grid grid-site">
        {page.tiles.map((t, i) => {
          const l = LAYOUT[i % LAYOUT.length]!;
          const file = pages.find((p) => p.path === t.href)?.file;
          const name = file ? getFirstHeading(file) : null;
          return (
            <li key={t.href} className={`wk-w col-span-4 ${l.col} ${l.shape}`}>
              <TransitionLink href={t.href} className="wk-w__link" aria-label={name ?? undefined} scroll>
                <span className="wk-w__crop" data-vt-source>
                  <Image src={t.path} alt={t.text} width={t.width} height={t.height} sizes={l.shape.includes("wide") ? "100vw" : "(min-width:768px) 66vw, 100vw"} priority={i < 2} />
                </span>
                <span className="wk-w__arrow" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="30" height="30" fill="none"><path d="M6 18 18 6M8 6h10v10" stroke="currentColor" strokeWidth="2.5" /></svg>
                </span>
              </TransitionLink>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
