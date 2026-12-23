import Link from "next/link";
import { editorFontVars } from "@/lib/editor/fonts";
import { renderDoc } from "@/lib/editor/renderer";
import { formatPostDate } from "@/lib/format";
import type { PublishedPost } from "@/lib/posts/public";
import { BlogSidebar } from "./sidebar";
import "./blog.css";

/** Editorial article: quiet single reading column, no scroll effects. */
export async function Article({ post }: { post: PublishedPost }) {
  const { meta } = post;
  const media = new Map(Object.entries(post.media));
  const cover = meta.coverMediaId ? media.get(meta.coverMediaId) : undefined;
  // owner rule: no repeated images. When the body already shows the cover image, the cover band is not repeated above it.
  const coverInBody = !!meta.coverMediaId && JSON.stringify(post.doc).includes(meta.coverMediaId);
  return (
    <main id="main" tabIndex={-1} className={`pg-under ${editorFontVars}`}>
      <article>
        <header className="po on-lime ar-head">
          <div className="container-site po__in">
            <h1 className="ar-head__h">{meta.title}</h1>
            <p className="ar-head__meta">
              {meta.author ? <Link href={`/author/${meta.author.slug}/`} className="cta-button">{meta.author.name}</Link> : null}
              <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time>
              {meta.category ? <Link href={`/category/${meta.category.slug}/`} className="cta-button">{meta.category.name}</Link> : null}
            </p>
          </div>
        </header>
        <div className="ar on-bone">
          <div className="container-site">
            {meta.coverMediaId && !coverInBody ? (
              <div className="ar-cover">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/media/${meta.coverMediaId}/`}
                  alt={meta.coverAlt ?? ""}
                  width={cover?.width ?? undefined}
                  height={cover?.height ?? undefined}
                  decoding="async"
                  fetchPriority="high"
                />
              </div>
            ) : null}
            <div className="ar-grid">
              <div className="doc ar-doc">{renderDoc(post.doc, { media })}</div>
              <div className="ar-side">
                <BlogSidebar />
              </div>
            </div>
          </div>
        </div>
      </article>
    </main>
  );
}
