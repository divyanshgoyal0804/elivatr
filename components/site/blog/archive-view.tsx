import Link from "next/link";
import { notFound } from "next/navigation";
import { getBlogLabels } from "@/lib/content";
import { getArchive, getTermName, searchPosts, type ArchiveFilter } from "@/lib/posts/public";
import { BlogSidebar } from "./sidebar";
import "./blog.css";
import { PostCardView } from "./post-card";

/**
 * The longer WordPress archive excerpt is used only while the post's published excerpt is still the imported one;
 * once an editor publishes a changed excerpt the CMS text wins.
 */
export function archiveExcerpt(entry: { text: string; importedExcerpt?: string } | undefined, current: string): string | undefined {
  return entry && entry.importedExcerpt !== undefined && entry.importedExcerpt.trim() === current.trim() ? entry.text : undefined;
}

export function archiveBase(f: ArchiveFilter): string {
  return f.kind === "all" ? "/blog/" : `/${f.kind}/${f.slug}/`;
}

/** Shared server view for /blog/, /category/x/, /tag/x/, /author/x/ (+ /page/N/). */
export async function ArchiveView({ filter, page, paged = false, search }: { filter: ArchiveFilter; page: number; paged?: boolean; search?: string }) {
  if (!Number.isInteger(page) || page < (paged ? 2 : 1)) notFound();
  const slug = filter.kind === "all" ? "" : filter.slug;
  const term = filter.kind === "all" ? null : await getTermName(filter.kind, slug);
  if (filter.kind !== "all" && !term) notFound();
  const term2 = search?.trim() ?? "";
  const searching = search !== undefined;
  const data = searching ? await searchPosts(term2, page) : await getArchive(filter.kind, slug, page);
  if (page > data.pages || (page > 1 && data.items.length === 0)) notFound();
  const labels = getBlogLabels();
  const base = archiveBase(filter);
  const qs = searching ? `?s=${encodeURIComponent(term2)}` : "";
  const pageHref = (n: number) => (n === 1 ? `${base}${qs}` : `${base}page/${n}/${qs}`);

  return (
    <main id="main" tabIndex={-1} className={filter.kind === "all" ? "pg-under" : undefined}>
      {filter.kind === "all" ? (
        <header className="po on-lime">
          <div className="container-site po__in">
            <h1 className="display po__h po__h--xl">{labels.heading.text}</h1>
          </div>
        </header>
      ) : (
        <>
          {/* The live archive pages carry no heading; the term name is kept for assistive tech only. */}
          <h1 className="visually-hidden">{term}</h1>
        </>
      )}
      <div className="bl on-bone">
        <div className="container-site bl__grid">
          <div className="bl__main">
            {searching && data.items.length === 0 ? (
              <p role="status" className="flex items-center gap-3 py-10">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5M8.5 8.5l5 5m0-5-5 5" /></svg>
                <span className="visually-hidden">No results for {term2}</span>
              </p>
            ) : null}
            <div className="bl__cards">
              {data.items.map((p) => (
                <PostCardView
                  key={p.slug}
                  post={p}
                  readMore={labels.readMore.text}
                  archive={filter.kind === "all" ? undefined : { by: labels.by, excerpt: archiveExcerpt(labels.archiveExcerpts[p.slug], p.excerpt) }}
                />
              ))}
            </div>
            {data.pages > 1 ? (
              <nav aria-label="Pagination" className="bl__pager">
                {page > 1 ? <Link href={pageHref(page - 1)} className="cta-button cta-button--outline" aria-label="Previous page" rel="prev">←</Link> : null}
                {page < data.pages ? <Link href={pageHref(page + 1)} className="cta-button cta-button--outline" aria-label="Next page" rel="next">→</Link> : null}
              </nav>
            ) : null}
          </div>
          <BlogSidebar term={term2} />
        </div>
      </div>
    </main>
  );
}
