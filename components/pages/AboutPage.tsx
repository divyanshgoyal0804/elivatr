import Image from "next/image";
import Link from "next/link";
import { loadPageByPath, sectionById, type PageItem } from "@/lib/content/pages";
import { Testimonials, type TestimonialItem } from "@/components/home/Testimonials";
import { Stats, type StatItem } from "./Stats";
import "./pages.css";

const txt = (i?: PageItem) => i?.text ?? "";

export function AboutPage() {
  const page = loadPageByPath("/about/");
  const sec = (id: string) => sectionById(page, id)!.items;
  const hero = sec("174ce416")[0]!;
  const intro = sec("89a9d15")[0]!;
  const beliefsH = sec("ff0d7f0")[0]!;
  const beliefs = ["3eed1fa", "4de62ed", "852ae15", "9c2f2e8"].map((id) => sec(id));
  const whyH = sec("cf08e6d")[0]!;
  const why = [
    [sec("9fb7b18")[0]!, sec("7b4de80")[0]!],
    [sec("d3f79d5")[0]!, sec("cca92f9")[0]!],
    [sec("25af24a")[0]!, sec("7e217f2")[0]!],
    [sec("4800a77")[0]!, sec("1c178ea")[0]!],
  ] as const;
  // The "Why Elivatr?" visual is the live theme's four-image hover list; the source records them at their
  // 150px display size, the files on disk are larger (natural sizes below).
  const NATURAL: Record<string, [number, number]> = {
    "2025-07-aaron-burden-25846-unsplash.webp": [1200, 850],
    "2025-07-caroline-grondin-95056-unsplash.webp": [1600, 1200],
    "2025-07-zz-newsletter-2.webp": [1600, 1099],
    "2025-07-ricardo-gomez-angel-223077-unsplash.webp": [1600, 1523],
  };
  const whyImgs = [...sec("e07be15")].sort((a, b) => Number((b.path ?? "").includes("aaron")) - Number((a.path ?? "").includes("aaron")));
  const statsH = sec("9815fb1")[0]!;
  const stats: StatItem[] = ["364c5cc", "5ebaebf", "e51328d", "2af3d45", "d932eb1"].map((id) => {
    const it = sec(id);
    return { label: txt(it[0]), value: txt(it[2]), suffix: txt(it[3]) };
  });
  const tmH = sec("cf77c0b")[0]!;

  // Testimonials: the complete carousel (quote + name + title + avatar), 11 unique entries.
  const tm = sectionById(page, "3f67767f")!.items;
  const items: TestimonialItem[] = [];
  const avatars = tm.filter((i) => i.role === "image");
  let k = -1;
  for (let i = 0; i < tm.length; i++) {
    const it = tm[i]!;
    if (it.role !== "testimonial") continue;
    const name = tm[i + 1]!;
    const title = tm[i + 2]?.role === "attribution" ? tm[i + 2]! : undefined;
    k++;
    const avatar = avatars.find((a) => a.text?.trim() === name.text?.trim()) ?? avatars[k]!;
    items.push({
      quote: txt(it),
      name: txt(name),
      title: txt(title),
      image: { path: avatar.path!, width: avatar.width!, height: avatar.height!, alt: txt(avatar) },
    });
  }
  const talk = sec("32cf6fc4");
  const talkHref = sec("33d918b")[0]!.href!;

  return (
    <main id="main" tabIndex={-1} className="pg pg-under">
      <header className="po on-lime">
        <div className="container-site po__in">
          <h1 className="display po__h po__h--xl" data-reveal="lines">{txt(hero)}</h1>
          <p className="po__lead">{txt(intro)}</p>
        </div>
      </header>

      <section className="ps on-ink" aria-labelledby="beliefs-h">
        <div className="container-site">
          <h2 id="beliefs-h" className="display ps__h" data-reveal="wipe">{txt(beliefsH)}</h2>
          <ul className="pg-beliefs">
            {beliefs.map((b) => (
              <li key={b[0]!.src}>
                <h3 className="display pg-beliefs__h">{txt(b[0])}</h3>
                <p>{txt(b[1])}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="ps on-bone" aria-labelledby="why-h">
        <div className="container-site">
        <h2 id="why-h" className="display ps__h" data-reveal="wipe">{txt(whyH)}</h2>
        <div className="grid-site pg-why">
          <figure id="image" className="col-span-4 md:col-span-5 pg-why__fig">
            {whyImgs.map((m) => {
              const [w, h] = NATURAL[m.path!.split("/").pop()!] ?? [m.width!, m.height!];
              return <Image key={m.src} src={m.path!} alt={txt(m)} width={w} height={h} sizes="(min-width:768px) 40vw, 100vw" />;
            })}
          </figure>
          <ol className="col-span-4 md:col-span-6 md:col-start-7 pg-why__list">
            {why.map(([h, p], i) => (
              <li key={h.src}>
                <h3 className="display pg-why__h">{h.href ? <a href={h.href}>{txt(h)}</a> : txt(h)}</h3>
                <p>{txt(p)}</p>
                <span className="pg-why__arrow" aria-hidden="true" data-i={i}>
                  <svg viewBox="0 0 24 24" width="24" height="24"><path d="M7 7l10 10M17 9v8H9" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
                </span>
              </li>
            ))}
          </ol>
        </div>
        </div>
      </section>

      <section className="ps on-lime" aria-labelledby="stats-h">
        <div className="container-site">
          <h2 id="stats-h" className="display ps__h" data-reveal="wipe">{txt(statsH)}</h2>
          <Stats items={stats} />
        </div>
      </section>

      <Testimonials heading={txt(tmH)} items={items} />

      <div className="pg-talk on-bone">
        <Link href={talkHref} className="pg-talk__link">
          <span className="pg-talk__track">
            {talk.map((t, i) => (
              <span key={i} className={i % 2 ? "pg-talk__o" : undefined} aria-hidden={i > 0 ? true : undefined}>
                {txt(t)}
              </span>
            ))}
          </span>
        </Link>
      </div>
    </main>
  );
}
