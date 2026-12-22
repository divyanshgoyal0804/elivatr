import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { getLatestPosts } from "@/lib/posts/public";

const fmt = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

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
    <section className="blog container-site" aria-labelledby="blog-h">
      <hr className="rule" />
      <h2 id="blog-h" className="text-subheading blog__h">
        {heading}
      </h2>
      <ul className="blog__grid grid-site">
        {posts.map((p, i) => (
          <li key={p.slug} className={`blog-card col-span-4 md:col-span-4 ${i === 0 ? "md:col-span-8" : ""}`}>
            <Link href={`/${p.slug}/`} className="blog-card__link">
              {p.coverMediaId ? (
                <span className="blog-card__img">
                  {/* /media serves its own variants; skip the optimizer (400s on re-seeded ids) */}
                  <Image src={`/media/${p.coverMediaId}/`} alt="" fill unoptimized sizes="(min-width: 768px) 40vw, 100vw" />
                </span>
              ) : null}
              <span className="blog-card__meta">
                <time dateTime={p.publishedAt}>{fmt.format(new Date(p.publishedAt))}</time>
                {p.category ? <span>{p.category.name}</span> : null}
              </span>
              <h3 className="text-heading">{p.title}</h3>
              <p>{truncateWords(p.excerpt, excerptWords)}</p>
              <span className="blog-card__more">{readMore}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
