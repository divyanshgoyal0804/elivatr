import Image from "next/image";
import Link from "next/link";
import { itemsOf, loadPageByPath } from "@/lib/content/pages";
import { WORK_DETAIL_PATHS } from "@/lib/routes";
import { VtReady } from "./vt";
import "./work-pages.css";

/**
 * Work detail: a lime opener with the title at poster scale and the brief, then every original image full-bleed in
 * sequence (each used once), then an icon-only arrow to the next project (the source has no next-project copy).
 */
export function ProjectDetail({ path }: { path: string }) {
  const page = loadPageByPath(path);
  const items = itemsOf(page);
  const h1 = items.find((i) => i.role === "heading")!;
  const brief = items.find((i) => i !== h1 && (i.role === "paragraph" || i.role === "heading" || i.role === "title"));
  const media = items.filter((i) => i.role === "image" && i.path);
  const seen = new Set<string>();
  const uniq = media.filter((m) => (seen.has(m.path!) ? false : (seen.add(m.path!), true)));
  const at = (WORK_DETAIL_PATHS as readonly string[]).indexOf(path);
  const nextPath = WORK_DETAIL_PATHS[(at + 1) % WORK_DETAIL_PATHS.length]!;
  const nextItems = itemsOf(loadPageByPath(nextPath));
  const nextTitle = nextItems.find((i) => i.role === "heading")?.text ?? "";
  // the band shows the next project's artwork: the first image that is not already on this page (none for the two Saldah pages, which share theirs)
  const here = new Set(media.map((m) => m.path));
  const nextArt = nextItems.find((i) => i.role === "image" && i.path && !here.has(i.path));
  return (
    <main id="main" tabIndex={-1} className="pj">
      <VtReady />
      <header className="pj-head on-lime">
        <div className="container-site pj-head__in">
          <h1 className="display pj-head__h">{h1.text}</h1>
          {brief ? <p className="pj-head__brief">{brief.text}</p> : null}
        </div>
      </header>
      <div className="pj-media">
        {uniq.map((m, i) => (
          <figure key={m.src} className="pj-fig" data-first={i === 0}>
            <Image
              src={m.path!}
              alt={m.text ?? ""}
              width={m.width!}
              height={m.height!}
              sizes="100vw"
              priority={i === 0}
              style={i === 0 ? { viewTransitionName: "work-hero" } : undefined}
            />
          </figure>
        ))}
      </div>
      <nav aria-label="Next project">
        <Link href={nextPath} className="pj-next" data-art={nextArt ? "true" : "false"}>
          {nextArt ? (
            <span className="pj-next__art">
              <Image src={nextArt.path!} alt="" fill sizes="(min-width: 900px) 50vw, 100vw" />
            </span>
          ) : null}
          <span className="pj-next__text on-ink">
            <span className="pj-next__title display">{nextTitle}</span>
            <span className="pj-next__arrow" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M4 12h16M13 5l7 7-7 7" stroke="currentColor" strokeWidth="2.25" /></svg>
            </span>
          </span>
        </Link>
      </nav>
    </main>
  );
}
