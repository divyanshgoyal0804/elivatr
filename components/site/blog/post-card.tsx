import Link from "next/link";
import { formatPostDate } from "@/lib/format";
import type { PostCard } from "@/lib/posts/public";

/** `archive` = the author/category/tag card variant of the live site: "by <author>" line and the longer WordPress excerpt. */
export function PostCardView({ post, readMore, archive }: { post: PostCard; readMore: string; archive?: { by: string; excerpt?: string } }) {
  const href = `/${post.slug}/`;
  return (
    <article className="group relative flex flex-col gap-3">
      <div className="flex items-center gap-3 text-small lowercase">
        <span aria-hidden className="h-px w-8 bg-ink" />
        <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time>
      </div>
      {post.category ? <p className="text-small lowercase">{post.category.name}</p> : null}
      {archive && post.author ? <p className="text-small lowercase">{archive.by} {post.author.name}</p> : null}
      <h2 className="text-subheading capitalize">
        <Link href={href} className="after:absolute after:inset-0">{post.title}</Link>
      </h2>
      {post.coverMediaId ? (
        <div className="aspect-[1.64] w-full overflow-hidden bg-ink/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/media/${post.coverMediaId}/`} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        </div>
      ) : null}
      <p className="text-body">{archive?.excerpt ?? post.excerpt}</p>
      <span aria-hidden className="cta-button cta-button--outline mt-2 w-fit self-start group-hover:bg-ink group-hover:text-paper">{readMore}</span>
    </article>
  );
}
