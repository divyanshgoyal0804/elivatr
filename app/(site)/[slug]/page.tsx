// Root-level pages: content/site pages (TEMP stubs from Task 4, prerendered) and blog articles
// (published posts from Postgres at their original root-level slugs, rendered on demand).
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { redirects } from "@/lib/db/schema";
import { Article } from "@/components/site/blog/article";
import { StubPage } from "@/components/site/stub-page";
import { listPages } from "@/lib/content";
import { getPublishedPost } from "@/lib/posts/public";

export const dynamicParams = true;

const rootPages = () =>
  listPages().flatMap((p) => {
    const m = /^\/([^/]+)\/$/.exec(p.path);
    // /blog/ has its own route (app/(site)/blog); everything else here is a stub awaiting its task.
    return m && m[1] && m[1] !== "blog" ? [{ slug: m[1], file: p.file }] : [];
  });

export function generateStaticParams() {
  return rootPages().map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (rootPages().some((p) => p.slug === slug)) return {};
  const post = await getPublishedPost(slug);
  if (!post) return {};
  const m = post.meta;
  return {
    title: m.seoTitle ?? m.title,
    description: m.seoDescription ?? m.excerpt,
    alternates: { canonical: m.canonical ?? `/${slug}/` },
    openGraph: {
      type: "article",
      title: m.seoTitle ?? m.title,
      description: m.seoDescription ?? m.excerpt,
      publishedTime: post.publishedAt,
      ...(m.ogImageMediaId ? { images: [`/media/${m.ogImageMediaId}/`] } : {}),
    },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = rootPages().find((p) => p.slug === slug);
  if (page) return <StubPage file={page.file} />;
  const post = await getPublishedPost(slug);
  if (!post) {
    // A published post that was renamed leaves a permanent redirect behind (308).
    const [r] = await getDb().select({ to: redirects.toSlug }).from(redirects).where(eq(redirects.fromSlug, slug)).limit(1);
    if (r) permanentRedirect(`/${r.to}/`);
    notFound();
  }
  return <Article post={post} />;
}
