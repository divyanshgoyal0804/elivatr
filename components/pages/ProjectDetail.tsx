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
  const nextTitle = itemsOf(loadPageByPath(nextPath)).find((i) => i.role === "heading")?.text ?? "";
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
      <nav className="pj-next on-ink" aria-label="Next project">
        <Link href={nextPath} className="pj-next__link" aria-label={nextTitle}>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12h16M13 5l7 7-7 7" stroke="currentColor" strokeWidth="2.25" /></svg>
        </Link>
      </nav>
    </main>
  );
}
