import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { formatPostDate } from "@/lib/format";
import { getLatestPosts } from "@/lib/posts/public";
import "./blog.css";

function truncateWords(text: string, n: number) {
  const w = text.trim().split(/\s+/);
  return w.length > n ? w.slice(0, n).join(" ") : text.trim();
}

/** Renders nothing when there are no published posts (never fakes posts). */
export async function LatestPosts({
  heading,
  readMore,
  excerptWords,
}: {
  heading: string;
  readMore: string;
  excerptWords: number;
}) {
  await connection();
  const posts = await getLatestPosts(1); // live shows a single latest card
  if (posts.length === 0) return null;
  return (
    <section className="blog on-bone" aria-labelledby="blog-h">
      <div className="container-site">
        <h2 id="blog-h" className="display blog__h fit-h" data-reveal="lines">{heading}</h2>
        <ul className="blog__grid">
          {posts.map((p) => (
            <li key={p.slug} className="blog-card">
              <Link href={`/${p.slug}/`} className="blog-card__link">
                {p.coverMediaId ? (
                  <span className="blog-card__img">
                    {/* /media serves its own variants; skip the optimizer (400s on re-seeded ids) */}
                    <Image src={`/media/${p.coverMediaId}/`} alt="" fill unoptimized sizes="(min-width: 900px) 58vw, 100vw" />
                  </span>
                ) : null}
                <span className="blog-card__text">
                  <span className="blog-card__meta">
                    <time dateTime={p.publishedAt}>{formatPostDate(p.publishedAt)}</time>
                    {p.category ? <span>{p.category.name}</span> : null}
                  </span>
                  <h3 className="blog-card__title">{p.title}</h3>
                  <p>{truncateWords(p.excerpt, excerptWords)}</p>
                  <span className="cta-button blog-card__more">{readMore}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
