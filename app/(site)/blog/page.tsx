import type { Metadata } from "next";
import { ArchiveView } from "@/components/site/blog/archive-view";
import { getPageSeo } from "@/lib/content";

export const dynamic = "force-dynamic"; // DB-backed; data is cached via tagged unstable_cache

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }): Promise<Metadata> {
  if ((await searchParams).s !== undefined) return { title: getPageSeo("/blog/")?.title, robots: { index: false, follow: true }, alternates: { canonical: "/blog/" } }; // results pages are not indexed
  const seo = getPageSeo("/blog/");
  return { title: seo?.title, description: seo?.description ?? undefined, alternates: { canonical: "/blog/" }, openGraph: { title: seo?.title, description: seo?.description ?? undefined } };
}

export default async function BlogPage({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
  const s = (await searchParams).s;
  return <ArchiveView filter={{ kind: "all" }} page={1} search={s === undefined ? undefined : Array.isArray(s) ? (s[0] ?? "") : s} />;
}
