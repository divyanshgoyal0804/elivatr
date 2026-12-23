import Link from "next/link";
import { getBlogLabels } from "@/lib/content";
import { getSidebarData } from "@/lib/posts/public";
import "./blog.css";

/**
 * The live blog's sidebar (Categories, Recent Posts, Search, Tags), labels from the source, data from published posts.
 * An ink panel with lime headings; below the content on phones. Search is a plain GET form (`/blog/?s=`), no JS.
 * The live theme's template-filler "about author" card is deliberately not rebuilt.
 */
export async function BlogSidebar({ term = "" }: { term?: string }) {
  const { sidebar } = getBlogLabels();
  const data = await getSidebarData();
  const h = "bs__h";
  const section = "bs__sec";
  return (
    <aside aria-label={sidebar.search.text} className="blog-sidebar bs on-ink">
      {data.categories.length ? (
        <section className={section} aria-labelledby="sb-cat">
          <h2 id="sb-cat" className={h}>{sidebar.categories.text}</h2>
          <ul className="bs__list">
            {data.categories.map((c) => (
              <li key={c.slug}><Link href={`/category/${c.slug}/`} className="footer-link">{c.name}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}
      {data.recent.length ? (
        <section className={section} aria-labelledby="sb-recent">
          <h2 id="sb-recent" className={h}>{sidebar.recentPosts.text}</h2>
          <ul className="bs__list">
            {data.recent.map((p) => (
              <li key={p.slug}><Link href={`/${p.slug}/`} className="footer-link">{p.title}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className={section} aria-labelledby="sb-search">
        <h2 id="sb-search" className={h}>{sidebar.search.text}</h2>
        <form method="get" action="/blog/" role="search" className="bs__search">
          <input
            type="search"
            name="s"
            defaultValue={term}
            placeholder={sidebar.searchPlaceholder.text}
            aria-label={sidebar.search.text}
            autoComplete="off"
            maxLength={100}
            className="bs__input"
          />
          <button type="submit" aria-label={sidebar.search.text} className="bs__go">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
          </button>
        </form>
      </section>
      {data.tags.length ? (
        <section className={section} aria-labelledby="sb-tags">
          <h2 id="sb-tags" className={h}>{sidebar.tags.text}</h2>
          <ul className="bs__tags">
            {data.tags.map((t) => (
              <li key={t.slug}><Link href={`/tag/${t.slug}/`} className="footer-link">{t.name}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}
