// TEMPORARY stub for every root-level page path in content/site (Task 4). Later tasks add
// dedicated route folders, which take precedence over this dynamic segment.
import { notFound } from "next/navigation";
import { StubPage } from "@/components/site/stub-page";
import { listPages } from "@/lib/content";

export const dynamicParams = false;

const rootPages = () =>
  listPages().flatMap((p) => {
    const m = /^\/([^/]+)\/$/.exec(p.path);
    return m && m[1] ? [{ slug: m[1], file: p.file }] : [];
  });

export function generateStaticParams() {
  return rootPages().map(({ slug }) => ({ slug }));
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = rootPages().find((p) => p.slug === slug);
  if (!page) notFound();
  return <StubPage file={page.file} />;
}
