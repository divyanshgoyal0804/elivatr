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
    <main id="main" tabIndex={-1} className="pg">
      <header className="container-site pg-head">
        <h1 className="text-display-lg">{h1.text}</h1>
      </header>
      <article className="container-site pg-case">
        <Link href={ROUTES.caseStudyIntraglobe} className="pg-case__cover" aria-labelledby="cs-title">
          <Image src={cover.path!} alt="" width={cover.width!} height={cover.height!} sizes="(min-width:1920px) 1840px, 100vw" priority />
        </Link>
        <div className="grid-site pg-case__text">
          <h2 id="cs-title" className="text-heading col-span-4 md:col-span-7" style={{ textTransform: "uppercase" }}>
            {title.text}
          </h2>
          <div className="col-span-4 md:col-span-4 md:col-start-9">
            <p className="text-lead">{summary.text}</p>
            <Link href={ROUTES.caseStudyIntraglobe} className="cta-button pg-case__more">
              {more.text}
            </Link>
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
      <figure className="pg-project__fig">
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
  return (
    <main id="main" tabIndex={-1} className="pg pg-project">
      <header className="container-site grid-site pg-project__head">
        <h1 className="text-display col-span-4 md:col-span-9">{intro[0]!.text}</h1>
        <p className="text-lead col-span-4 md:col-span-6 md:col-start-7 pg-project__brief">{intro[1]!.text}</p>
      </header>
      <div className="container-site pg-project__media">
        <Fig id="7fcc65d" first />
      </div>

      <section className="container-site grid-site pg-story">
        <h2 className="text-heading col-span-4 md:col-span-4">{challengeH.text}</h2>
        <p className="col-span-4 md:col-span-6 md:col-start-6">{sec("d14f9e8")[0]!.text}</p>
      </section>

      <section className="container-site grid-site pg-story">
        <h2 className="text-heading col-span-4 md:col-span-4">{sec("02451e9")[0]!.text}</h2>
        <div className="col-span-4 md:col-span-6 md:col-start-6 pg-story__body">
          <p>{approach[0]!.text}</p>
          <ul>
            {list(approach).map((p) => (
              <li key={p.src}>{p.text}</li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container-site pg-project__media">
        {["73b39b2", "4c45b38", "b1f4ef5", "423c8ed", "6a65080", "ac31c8f", "470ce70"].map((id) => (
          <Fig key={id} id={id} />
        ))}
      </div>

      <section className="container-site grid-site pg-story">
        <h2 className="text-heading col-span-4 md:col-span-4">{sec("540e1c6")[0]!.text}</h2>
        <p className="col-span-4 md:col-span-6 md:col-start-6">{sec("ee5e24e")[0]!.text}</p>
      </section>

      <section className="container-site grid-site pg-story">
        <h2 className="text-heading col-span-4 md:col-span-4">{impact[0]!.text}</h2>
        <div className="col-span-4 md:col-span-6 md:col-start-6 pg-story__body">
          <p>{impact[1]!.text}</p>
          <ul>
            {impact.slice(2).map((p) => (
              <li key={p.src}>{p.text}</li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container-site pg-project__media">
        <Fig id="8b7641a" />
      </div>

      {/* "prev project" / "next project": the live theme linked to demo portfolio items that do not exist; shown as inert labels. */}
      <div className="container-site pg-casenav" aria-hidden="false">
        {nav
          .filter((n) => n.role === "link" && n.text)
          .map((n) => (
            <span key={n.src} className="pg-casenav__item">
              {n.text}
            </span>
          ))}
      </div>
    </main>
  );
}
