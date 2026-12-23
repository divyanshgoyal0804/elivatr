import Image from "next/image";
import Link from "next/link";
import { itemsOf, loadPageByPath, sectionById } from "@/lib/content/pages";
import { ROUTES } from "@/lib/routes";
import "./pages.css";

/** /case-studies/: one long-form study (Intraglobe) presented as a full-bleed cover with its summary. */
export function CaseStudiesIndex() {
  const page = loadPageByPath("/case-studies/");
  const h1 = sectionById(page, "fe26192")!.items[0]!;
  const title = sectionById(page, "3fb0aa6")!.items[0]!;
  const summary = sectionById(page, "4c58922")!.items[0]!;
  const more = sectionById(page, "da05bc2")!.items[0]!;
  const cover = itemsOf(page).find((i) => i.role === "background-image" && (i.width ?? 0) >= 1600)!;
  return (
    <main id="main" tabIndex={-1} className="pg pg-under">
      <header className="po on-lime">
        <div className="container-site po__in">
          <h1 className="display po__h po__h--xl" data-reveal="lines">{h1.text}</h1>
        </div>
      </header>
      <article className="pg-case">
        <Link href={ROUTES.caseStudyIntraglobe} className="pg-case__cover" aria-labelledby="cs-title" data-plate>
          <Image src={cover.path!} alt="" width={cover.width!} height={cover.height!} sizes="100vw" priority />
        </Link>
        <div className="on-ink pg-case__text">
          <div className="container-site pg-case__in">
            <h2 id="cs-title" className="display pg-case__h" style={{ textTransform: "uppercase" }}>{title.text}</h2>
            <div className="pg-case__side">
              <p className="po__lead">{summary.text}</p>
              <Link href={ROUTES.caseStudyIntraglobe} className="cta-button cta-button--lime cta-button--lg">
                {more.text}
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.5" /></svg>
              </Link>
            </div>
          </div>
        </div>
      </article>
    </main>
  );
}

export function CaseStudyDetail({ path }: { path: string }) {
  const page = loadPageByPath(path);
  const sec = (id: string) => sectionById(page, id)!.items;
  const media = (id: string) => sec(id)[0]!;
  const Fig = ({ id, first }: { id: string; first?: boolean }) => {
    const m = media(id);
    return (
      <figure className="pj-fig" data-plate>
        <Image src={m.path!} alt={m.text ?? ""} width={m.width!} height={m.height!} sizes="(min-width:1920px) 1840px, 100vw" priority={first} />
      </figure>
    );
  };
  const list = (items: ReturnType<typeof sec>) => items.slice(1);
  const challengeH = sec("5d2aa73")[0]!;
  const approach = sec("18796eb");
  const impact = sec("d08a500");
  const intro = sec("ff32b2b");
  const nav = sec("6e09cdd0");
  const Story = ({ h, children, tone }: { h: string; children: React.ReactNode; tone: "bone" | "ink" | "lime" }) => (
    <section className={`ps on-${tone}`}>
      <div className="container-site pg-story">
        <h2 className="display pg-story__h">{h}</h2>
        <div className="pg-story__body">{children}</div>
      </div>
    </section>
  );
  return (
    <main id="main" tabIndex={-1} className="pg pg-under">
      <header className="po on-lime">
        <div className="container-site po__in">
          <h1 className="display po__h po__h--xl" data-reveal="lines">{intro[0]!.text}</h1>
          <p className="po__lead">{intro[1]!.text}</p>
        </div>
      </header>
      <div className="pj-media"><Fig id="7fcc65d" first /></div>

      <Story h={challengeH.text!} tone="bone"><p>{sec("d14f9e8")[0]!.text}</p></Story>

      <Story h={sec("02451e9")[0]!.text!} tone="ink">
        <p>{approach[0]!.text}</p>
        <ul>{list(approach).map((p) => (<li key={p.src}>{p.text}</li>))}</ul>
      </Story>

      <div className="pj-media">
        {["73b39b2", "4c45b38", "b1f4ef5", "423c8ed", "6a65080", "ac31c8f", "470ce70"].map((id) => (
          <Fig key={id} id={id} />
        ))}
      </div>

      <Story h={sec("540e1c6")[0]!.text!} tone="lime"><p>{sec("ee5e24e")[0]!.text}</p></Story>

      <Story h={impact[0]!.text!} tone="ink">
        <p>{impact[1]!.text}</p>
        <ul>{impact.slice(2).map((p) => (<li key={p.src}>{p.text}</li>))}</ul>
      </Story>

      <div className="pj-media"><Fig id="8b7641a" /></div>

      {/* "prev project" / "next project": the live theme linked to demo portfolio items that do not exist; shown as inert labels. */}
      <div className="pg-casenav on-lime" aria-hidden="false">
        <div className="container-site pg-casenav__in">
          {nav
            .filter((n) => n.role === "link" && n.text)
            .map((n) => (
              <span key={n.src} className="pg-casenav__item display">{n.text}</span>
            ))}
        </div>
      </div>
    </main>
  );
}
