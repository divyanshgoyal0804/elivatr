import Link from "next/link";
import { altOf, loadPageByPath, type PageItem } from "@/lib/content/pages";
import Image from "next/image";
import { SERVICE_ART, SERVICE_LEAD } from "@/lib/content/service-art";
import "./service-page.css";

const txt = (i?: PageItem) => i?.text ?? "";

export function ServicePage({ path }: { path: string }) {
  const page = loadPageByPath(path);
  const sections = page.sections;
  const h1 = sections[0]!.items[0]!;
  // TOC rows: heading carrying an in-page anchor (+ the empty link item that repeats it).
  const toc: PageItem[] = [];
  let i = 1;
  for (; i < sections.length; i++) {
    const it = sections[i]!.items[0]!;
    if (it.role === "heading" && it.href && it.href.startsWith("#") && it.href !== "#" && sections[i]!.items.some((x) => x.role === "link")) toc.push(it);
    else break;
  }
  // Topic blocks: heading → intro (title) → link list → outro (title)
  const topics: { h: PageItem; intro?: PageItem; links: PageItem[]; outro?: PageItem }[] = [];
  let faqHead: PageItem | undefined;
  let faq: PageItem[] = [];
  const images: PageItem[] = [];
  for (; i < sections.length; i++) {
    const items = sections[i]!.items;
    const first = items[0]!;
    if (first.role === "heading" && /frequently asked/i.test(first.text ?? "")) {
      faqHead = first;
      continue;
    }
    if (first.role === "title" && /^\d+\./.test(first.text ?? "")) {
      faq = items.filter((x) => x.role !== "image");
      images.push(...items.filter((x) => x.role === "image"));
      continue;
    }
    if (items.some((x) => x.role === "image")) {
      images.push(...items.filter((x) => x.role === "image"));
      continue;
    }

    if (first.role === "heading") topics.push({ h: first, links: [] });
    else {
      const t = topics[topics.length - 1]!;
      if (items.some((x) => x.role === "link")) t.links = items.filter((x) => x.role === "link");
      else if (!t.intro) t.intro = first;
      else t.outro = first;
    }
  }
  const art = SERVICE_ART[path] ?? [];
  const lead = SERVICE_LEAD[path];
  const altByPath = new Map(images.filter((m) => m.path && m.text).map((m) => [m.path!, altOf(m)]));
  const ids = topics.map((t, n) => (toc[n]?.href ?? `#${n}`).slice(1));
  const faqPairs: { q: PageItem; a?: PageItem }[] = [];
  for (const it of faq) {
    if (it.role === "title") faqPairs.push({ q: it });
    else faqPairs[faqPairs.length - 1]!.a = it;
  }

  return (
    <main id="main" tabIndex={-1} className="sp">
      <header className="sp-hero on-lime">
        <div className="container-site sp-hero__in">
          <h1 className="display sp-hero__h" data-reveal="lines">{txt(h1)}</h1>
          {lead ? (
            <figure className="sp-hero__art" data-plate data-wide={lead.width / lead.height > 1.9 ? "true" : undefined}>
              <Image src={lead.path} alt={altByPath.get(lead.path) ?? ""} width={lead.width} height={lead.height} loading="eager" fetchPriority="high" sizes={lead.width / lead.height > 1.9 ? "100vw" : "(min-width: 900px) 46vw, 100vw"} />
            </figure>
          ) : null}
          <nav className="sp-toc" aria-label="On this page">
            <ul>
              {toc.map((t, n) => (
                <li key={t.src}>
                  <a className="cta-button" href={`#${ids[n]}`}>
                    <span>{txt(t)}</span>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14m0 0-6-6m6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      {topics.map((t, n) => {
        const pics = art[n] ?? [];
        return (
          <section key={t.h.src} id={ids[n]} className={`sp-topic ${n % 2 === 0 ? "on-bone" : "on-ink"}`} aria-labelledby={`${ids[n]}-h`}>
            <div className="container-site sp-topic__grid">
              <h2 id={`${ids[n]}-h`} className="display sp-topic__h" data-reveal="lines">{txt(t.h)}</h2>
              <div className="sp-topic__body">
                {t.intro ? <p className="sp-topic__lead">{txt(t.intro)}</p> : null}
                {t.links.length ? (
                  <ul className="sp-topic__links">
                    {t.links.map((l) => (
                      <li key={l.src}>
                        <Link className={`cta-button ${n % 2 === 0 ? "" : "cta-button--lime"}`} href={l.href ?? "/contact/"}>{txt(l)}</Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {t.outro ? <p className="sp-topic__outro">{txt(t.outro)}</p> : null}
              </div>
            </div>
            {pics.length ? (
              <div className="sp-art" data-count={pics.length}>
                {pics.map((m) => (
                  <figure key={m.path} className="sp-art__fig" data-plate>
                    <Image src={m.path} alt={altByPath.get(m.path) ?? ""} width={m.width} height={m.height} sizes={pics.length > 1 ? "(min-width: 768px) 60vw, 100vw" : "100vw"} />
                  </figure>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}

      {faqHead ? (
        <section className="sp-faq on-black" aria-labelledby="faq-h">
          <div className="container-site">
            <h2 id="faq-h" className="display sp-faq__h" data-reveal="chars">{txt(faqHead)}</h2>
            <div className="sp-faq__list">
              {faqPairs.map((f, n) => (
                <details key={f.q.src} name="faq" open={n === 0}>
                  <summary>
                    <span>{txt(f.q)}</span>
                    <span className="sp-faq__plus" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg></span>
                  </summary>
                  <p>{txt(f.a)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
