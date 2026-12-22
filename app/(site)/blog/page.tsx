import type { Metadata } from "next";
import { ArchiveView } from "@/components/site/blog/archive-view";
import { getPageSeo } from "@/lib/content";

export const dynamic = "force-dynamic"; // DB-backed; data is cached via tagged unstable_cache

export function generateMetadata(): Metadata {
  const seo = getPageSeo("/blog/");
  return { title: seo?.title, description: seo?.description ?? undefined, alternates: { canonical: "/blog/" }, openGraph: { title: seo?.title, description: seo?.description ?? undefined } };
}

export default function BlogPage() {
  return <ArchiveView filter={{ kind: "all" }} page={1} />;
}
