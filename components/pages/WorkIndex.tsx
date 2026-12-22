import Image from "next/image";
import { getFirstHeading, listPages } from "@/lib/content";
import { loadPageByPath } from "@/lib/content/pages";
import { TransitionLink, VtReset } from "./vt";
import "./pages.css";

interface Tile {
  text: string;
  path: string;
  width: number;
  height: number;
  href: string;
}

/**
 * Asymmetric 12-column rhythm: full-bleed → offset pair → … Artwork gets the space; the live page has
 * no captions or filters (work.json.filters is empty), so none are invented.
 */
const LAYOUT = [
  { col: "md:col-span-12", shape: "" },
  { col: "md:col-span-7 md:col-start-1", shape: "" },
  { col: "md:col-span-5 md:col-start-8", shape: "pg-w--push" },
  { col: "md:col-span-8 md:col-start-3", shape: "" },
  { col: "md:col-span-12", shape: "" },
  { col: "md:col-span-6 md:col-start-7", shape: "" },
] as const;

export function WorkIndex() {
  const page = loadPageByPath("/work/") as unknown as { tiles: Tile[] };
  const pages = listPages();
  return (
    <main id="main" tabIndex={-1} className="pg">
      <h1 className="visually-hidden">{getFirstHeading("work.json") ?? "Work"}</h1>
      <VtReset />
      <ul className="pg-work container-site grid-site">
        {page.tiles.map((t, i) => {
          const l = LAYOUT[i % LAYOUT.length]!;
          const file = pages.find((p) => p.path === t.href)?.file;
          const name = file ? getFirstHeading(file) : null;
          return (
            <li key={t.href} className={`pg-w col-span-4 ${l.col} ${l.shape}`}>
              <TransitionLink href={t.href} className="pg-w__link" aria-label={name ?? undefined} scroll>
                <span className="pg-w__crop" data-vt-source>
                  <Image src={t.path} alt={t.text} width={t.width} height={t.height} sizes={i % 6 === 0 || i % 6 === 4 ? "100vw" : "(min-width:768px) 66vw, 100vw"} priority={i < 2} />
                </span>
              </TransitionLink>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
