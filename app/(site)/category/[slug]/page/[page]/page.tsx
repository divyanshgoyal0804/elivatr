import { ArchiveView } from "@/components/site/blog/archive-view";

export const dynamic = "force-dynamic"; // DB-backed; data is cached via tagged unstable_cache

export default async function Page({ params }: { params: Promise<{ slug: string; page: string }> }) {
  const { slug, page } = await params;
  return <ArchiveView filter={{ kind: "category", slug }} page={Number(page)} paged />;
}
