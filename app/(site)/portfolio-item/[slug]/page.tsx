import { notFound } from "next/navigation";
import { CaseStudyDetail } from "@/components/pages/CaseStudies";
import { listPages } from "@/lib/content";
import { pageMetadata } from "@/lib/content/pages";

export const dynamicParams = false;

const items = () =>
  listPages().flatMap((p) => {
    const m = /^\/portfolio-item\/([^/]+)\/$/.exec(p.path);
    return m && m[1] ? [{ slug: m[1], path: p.path }] : [];
  });

export const generateStaticParams = () => items().map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const hit = items().find((p) => p.slug === slug);
  return hit ? pageMetadata(hit.path) : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const hit = items().find((p) => p.slug === slug);
  if (!hit) notFound();
  return <CaseStudyDetail path={hit.path} />;
}
