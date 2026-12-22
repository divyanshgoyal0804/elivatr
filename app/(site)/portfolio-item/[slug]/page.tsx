// TEMPORARY stub (Task 4) for /portfolio-item/<slug>/ case-study details.
import { notFound } from "next/navigation";
import { StubPage } from "@/components/site/stub-page";
import { listPages } from "@/lib/content";

export const dynamicParams = false;

const items = () =>
  listPages().flatMap((p) => {
    const m = /^\/portfolio-item\/([^/]+)\/$/.exec(p.path);
    return m && m[1] ? [{ slug: m[1], file: p.file }] : [];
  });

export function generateStaticParams() {
  return items().map(({ slug }) => ({ slug }));
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = items().find((p) => p.slug === slug);
  if (!page) notFound();
  return <StubPage file={page.file} />;
}
