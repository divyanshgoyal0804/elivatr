import { getFirstHeading } from "@/lib/content";

/**
 * TEMPORARY route stub (Task 4): empty <main> with the page's exact h1 from content/site.
 * Later tasks replace each route with the real page.
 */
export function StubPage({ file }: { file: string }) {
  const h1 = getFirstHeading(file);
  return <main id="main" tabIndex={-1}>{h1 ? <h1 className="container-site py-section-sm text-display">{h1}</h1> : null}</main>;
}
