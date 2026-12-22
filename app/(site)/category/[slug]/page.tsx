import type { Metadata } from "next";
import { ArchiveView } from "@/components/site/blog/archive-view";
import { getPageSeo } from "@/lib/content";
import { getTermName } from "@/lib/posts/public";

export const dynamic = "force-dynamic"; // DB-backed; data is cached via tagged unstable_cache

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const seo = getPageSeo(`/category/${slug}/`);
  const name = seo ? null : await getTermName("category", slug);
  const title = seo?.title ?? (name ? `${name} Archives - Elivatr` : undefined);
  return { title, alternates: { canonical: `/category/${slug}/` }, openGraph: { title } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ArchiveView filter={{ kind: "category", slug }} page={1} />;
}
