import type { Metadata } from "next";
import { ArchiveView } from "@/components/site/blog/archive-view";
import { getPageSeo } from "@/lib/content";

export const dynamic = "force-dynamic"; // DB-backed; data is cached via tagged unstable_cache

export async function generateMetadata({ params, searchParams }: { params: Promise<{ page: string }>; searchParams: Promise<{ s?: string | string[] }> }): Promise<Metadata> {
  const { page } = await params;
  if ((await searchParams).s !== undefined) return { title: getPageSeo("/blog/")?.title, robots: { index: false, follow: true }, alternates: { canonical: "/blog/" } };
  const seo = getPageSeo("/blog/");
  return { title: seo?.title, description: seo?.description ?? undefined, alternates: { canonical: `/blog/page/${page}/` } };
}

export default async function BlogPaged({ params, searchParams }: { params: Promise<{ page: string }>; searchParams: Promise<{ s?: string | string[] }> }) {
  const { page } = await params;
  const s = (await searchParams).s;
  return <ArchiveView filter={{ kind: "all" }} page={Number(page)} paged search={s === undefined ? undefined : Array.isArray(s) ? (s[0] ?? "") : s} />;
}
