import { itemsOf, loadPageByPath } from "@/lib/content/pages";
import "./pages.css";

/** Long-form legal text (privacy policy / terms): a single reading column, headings kept in source order. */
export function LegalPage({ path, hiddenTitle }: { path: string; hiddenTitle?: string }) {
  const items = itemsOf(loadPageByPath(path));
  let seenFirst = false;
  return (
    <main id="main" tabIndex={-1} className="pg">
      {hiddenTitle ? <h1 className="visually-hidden">{hiddenTitle}</h1> : null}
      <article className="container-site grid-site pg-legal">
        <div className="col-span-4 md:col-span-8 md:col-start-3 pg-legal__body">
          {items.map((i) => {
            if (i.role === "heading") {
              const numbered = /^\d+\./.test(i.text ?? "");
              if (numbered) return <h3 key={i.src} className="text-subheading">{i.text}</h3>;
              if (!hiddenTitle && !seenFirst) {
                seenFirst = true;
                return <h1 key={i.src} className="text-display">{i.text}</h1>;
              }
              return <h2 key={i.src} className="text-heading">{i.text}</h2>;
            }
            return <p key={i.src}>{i.text}</p>;
          })}
        </div>
      </article>
    </main>
  );
}
