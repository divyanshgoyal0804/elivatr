// Root-level pages: the six service pages and the portfolio project details (content/site, prerendered),
// plus blog articles (published posts from Postgres at their original root-level slugs, rendered on demand).
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { redirects } from "@/lib/db/schema";
import { Article } from "@/components/site/blog/article";
import { ProjectDetail } from "@/components/pages/ProjectDetail";
import { ServicePage } from "@/components/pages/ServicePage";
import { pageMetadata } from "@/lib/content/pages";
import { getPublishedPost } from "@/lib/posts/public";
import { SERVICE_PATHS, WORK_DETAIL_PATHS } from "@/lib/routes";

export const dynamicParams = true;

const kindOf = (slug: string): "service" | "project" | null => {
  const p = `/${slug}/`;
  if ((SERVICE_PATHS as readonly string[]).includes(p)) return "service";
  if ((WORK_DETAIL_PATHS as readonly string[]).includes(p)) return "project";
  return null;
};

export function generateStaticParams() {
  return [...SERVICE_PATHS, ...WORK_DETAIL_PATHS].map((p) => ({ slug: p.replaceAll("/", "") }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (kindOf(slug)) return pageMetadata(`/${slug}/`);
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
  const kind = kindOf(slug);
  if (kind === "service") return <ServicePage path={`/${slug}/`} />;
  if (kind === "project") return <ProjectDetail path={`/${slug}/`} />;
  const post = await getPublishedPost(slug);
  if (!post) {
    // A published post that was renamed leaves a permanent redirect behind (308).
    const [r] = await getDb().select({ to: redirects.toSlug }).from(redirects).where(eq(redirects.fromSlug, slug)).limit(1);
    if (r) permanentRedirect(`/${r.to}/`);
    notFound();
  }
  return <Article post={post} />;
}
