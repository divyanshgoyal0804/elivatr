import Link from "next/link";
import { editorFontVars } from "@/lib/editor/fonts";
import { renderDoc } from "@/lib/editor/renderer";
import { formatPostDate } from "@/lib/format";
import type { PublishedPost } from "@/lib/posts/public";
import { BlogSidebar } from "./sidebar";

/** Editorial article: quiet single reading column, no scroll effects. */
export async function Article({ post }: { post: PublishedPost }) {
  const { meta } = post;
  const media = new Map(Object.entries(post.media));
  const cover = meta.coverMediaId ? media.get(meta.coverMediaId) : undefined;
  return (
    <main id="main" tabIndex={-1} className={`pb-section ${editorFontVars}`}>
      <article>
        <div className="container-site pt-section-sm">
          <div className="grid-site">
            {meta.coverMediaId ? (
              <div className="col-span-4 md:col-span-12 lg:col-span-8 lg:col-start-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/media/${meta.coverMediaId}/`}
                  alt={meta.coverAlt ?? ""}
                  width={cover?.width ?? undefined}
                  height={cover?.height ?? undefined}
                  decoding="async"
                  fetchPriority="high"
                  className="h-auto w-full"
                />
              </div>
            ) : null}
            <header className="col-span-4 mt-10 md:col-span-10 md:col-start-2 lg:col-span-6 lg:col-start-4">
              <h1 className="text-display">{meta.title}</h1>
              <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-small">
                {meta.author ? <Link href={`/author/${meta.author.slug}/`} className="footer-link">{meta.author.name}</Link> : null}
                <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time>
                {meta.category ? <Link href={`/category/${meta.category.slug}/`} className="footer-link">{meta.category.name}</Link> : null}
              </p>
            </header>
            <div className="doc col-span-4 mt-10 md:col-span-10 md:col-start-2 lg:col-span-6 lg:col-start-4">
              {renderDoc(post.doc, { media })}
            </div>
            <div className="col-span-4 md:col-span-10 md:col-start-2 lg:col-span-3 lg:col-start-10 lg:row-start-2">
              <BlogSidebar />
            </div>
          </div>
        </div>
      </article>
    </main>
  );
}
