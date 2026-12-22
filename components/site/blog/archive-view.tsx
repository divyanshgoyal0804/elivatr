import Link from "next/link";
import { notFound } from "next/navigation";
import { getBlogLabels } from "@/lib/content";
import { getArchive, getTermName, type ArchiveFilter } from "@/lib/posts/public";
import { PostCardView } from "./post-card";

export function archiveBase(f: ArchiveFilter): string {
  return f.kind === "all" ? "/blog/" : `/${f.kind}/${f.slug}/`;
}

/** Shared server view for /blog/, /category/x/, /tag/x/, /author/x/ (+ /page/N/). */
export async function ArchiveView({ filter, page, paged = false }: { filter: ArchiveFilter; page: number; paged?: boolean }) {
  if (!Number.isInteger(page) || page < (paged ? 2 : 1)) notFound();
  const slug = filter.kind === "all" ? "" : filter.slug;
  const term = filter.kind === "all" ? null : await getTermName(filter.kind, slug);
  if (filter.kind !== "all" && !term) notFound();
  const data = await getArchive(filter.kind, slug, page);
  if (page > data.pages || (page > 1 && data.items.length === 0)) notFound();
  const labels = getBlogLabels();
  const base = archiveBase(filter);
  const pageHref = (n: number) => (n === 1 ? base : `${base}page/${n}/`);

  return (
    <main id="main" tabIndex={-1}>
      {filter.kind === "all" ? (
        <div className="container-site pt-section-sm">
          <h1 className="text-display pb-4">{labels.heading.text}</h1>
          <hr className="rule-bold" />
        </div>
      ) : (
        <div className="container-site pt-section-sm">
          {/* The live archive pages carry no heading; the term name is kept for assistive tech only. */}
          <h1 className="visually-hidden">{term}</h1>
        </div>
      )}
      <div className="container-site py-section-sm">
        <div className="grid-site">
          <div className="col-span-4 md:col-span-12 lg:col-span-9 lg:col-start-4">
            <div className="grid gap-x-[var(--gutter)] gap-y-14 sm:grid-cols-2 xl:grid-cols-3">
              {data.items.map((p) => (
                <PostCardView
                  key={p.slug}
                  post={p}
                  readMore={labels.readMore.text}
                  archive={filter.kind === "all" ? undefined : { by: labels.by, excerpt: labels.archiveExcerpts[p.slug]?.text }}
                />
              ))}
            </div>
            {data.pages > 1 ? (
              <nav aria-label="Pagination" className="mt-14 flex gap-3">
                {page > 1 ? <Link href={pageHref(page - 1)} className="cta-button cta-button--outline" aria-label="Previous page" rel="prev">←</Link> : null}
                {page < data.pages ? <Link href={pageHref(page + 1)} className="cta-button cta-button--outline" aria-label="Next page" rel="next">→</Link> : null}
              </nav>
            ) : null}
          </div>
        </div>
      </div>
    </main>
  );
}
