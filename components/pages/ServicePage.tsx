import Link from "next/link";
import { altOf, loadPageByPath, manifestSelector, type PageItem } from "@/lib/content/pages";
import Image from "next/image";
import { SERVICE_ART } from "@/lib/content/service-art";
import "./pages.css";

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
  // Each topic had its own slider on the live page. Recover the slider of every image from its source
  // selector, drop mobile-only twins, de-duplicate loop clones, keep source order.
  const groups = new Map<string, PageItem[]>();
  for (const m of images) {
    if (!m.path || (m.width ?? 0) < 1000) continue;
    const key = /#(swiper[\w-]*)/.exec(manifestSelector(m.src) ?? "")?.[1] ?? m.src;
    const g = groups.get(key) ?? [];
    if (!g.some((x) => x.path === m.path)) g.push(m);
    groups.set(key, g);
  }
  const sliders = [...groups.values()].filter((g) => g[0]!.surface !== "mobile");
  const art = SERVICE_ART[path] ?? [];
  const altByPath = new Map(images.filter((m) => m.path && m.text).map((m) => [m.path!, altOf(m)]));
  const ids = topics.map((t, n) => (toc[n]?.href ?? `#${n}`).slice(1));
  const faqPairs: { q: PageItem; a?: PageItem }[] = [];
  for (const it of faq) {
    if (it.role === "title") faqPairs.push({ q: it });
    else faqPairs[faqPairs.length - 1]!.a = it;
  }

  return (
    <main id="main" tabIndex={-1} className="pg">
      <header className="pg-head container-site">
        <h1 className="text-display">{txt(h1)}</h1>
      </header>

      <nav className="container-site pg-toc" aria-label="On this page">
        <ul>
          {toc.map((t, n) => (
            <li key={t.src}>
              <a href={`#${ids[n]}`}>
                <span>{txt(t)}</span>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14m0 0l-6-6m6 6l6-6" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {topics.map((t, n) => {
        return (
          <section key={t.h.src} id={ids[n]} className="pg-topic container-site" aria-labelledby={`${ids[n]}-h`}>
            <hr className="rule-bold" />
            <div className="grid-site pg-topic__grid">
              <h2 id={`${ids[n]}-h`} className="text-heading col-span-4 md:col-span-6">{txt(t.h)}</h2>
              <div className="col-span-4 md:col-span-5 md:col-start-8 pg-topic__body">
                {t.intro ? <p className="text-lead">{txt(t.intro)}</p> : null}
                {t.links.length ? (
                  <ul className="pg-topic__links">
                    {t.links.map((l) => (
                      <li key={l.src}>
                        <Link href={l.href ?? "/contact/"}>{txt(l)}</Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {t.outro ? <p>{txt(t.outro)}</p> : null}
              </div>
            </div>
            {art[n]?.length ? (
              <div className="pg-art" data-count={art[n]!.length}>
                {art[n]!.map((m) => (
                  <figure key={m.path} className="pg-art__fig">
                    <Image src={m.path} alt={altByPath.get(m.path) ?? ""} width={m.width} height={m.height} sizes="(min-width:1920px) 1840px, 100vw" />
                  </figure>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}

      {faqHead ? (
        <section className="pg-faq container-site" aria-labelledby="faq-h">
          <hr className="rule-bold" />
          <div className="grid-site">
            <h2 id="faq-h" className="text-heading col-span-4 md:col-span-4">{txt(faqHead)}</h2>
            <div className="col-span-4 md:col-span-8 pg-faq__list">
              {faqPairs.map((f, n) => (
                <details key={f.q.src} name="faq" open={n === 0}>
                  <summary>
                    <span className="text-subheading">{txt(f.q)}</span>
                    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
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
