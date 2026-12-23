import Link from "next/link";
import { formatPostDate } from "@/lib/format";
import type { PostCard } from "@/lib/posts/public";

/** `archive` = the author/category/tag card variant of the live site: "by <author>" line and the longer WordPress excerpt. */
export function PostCardView({ post, readMore, archive }: { post: PostCard; readMore: string; archive?: { by: string; excerpt?: string } }) {
  const href = `/${post.slug}/`;
  return (
    <article className="pc">
      {post.coverMediaId ? (
        <div className="pc__img" data-plate>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/media/${post.coverMediaId}/`} alt="" loading="lazy" decoding="async" />
        </div>
      ) : null}
      <div className="pc__meta lowercase">
        <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time>
        {post.category ? <span>{post.category.name}</span> : null}
        {archive && post.author ? <span>{archive.by} {post.author.name}</span> : null}
      </div>
      <h2 className="pc__title capitalize">
        <Link href={href} className="pc__link">{post.title}</Link>
      </h2>
      <p className="pc__text">{archive?.excerpt ?? post.excerpt}</p>
      <span aria-hidden className="cta-button pc__more">{readMore}</span>
    </article>
  );
}
