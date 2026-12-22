import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Article } from "@/components/site/blog/article";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { requireAdmin } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { collectMediaIds, emptyDoc, safeParseDoc } from "@/lib/editor/schema";
import { loadMediaMap, type PublishedPost } from "@/lib/posts/public";
import { buildMeta } from "@/lib/posts/publish";
import "./preview.css";

export const dynamic = "force-dynamic";
// robots noindex/nofollow comes from app/admin/layout.tsx; Cache-Control: private, no-store from next.config headers()
export const metadata: Metadata = { title: "Preview · Elivatr admin", robots: { index: false, follow: false, nocache: true } };

/** The CURRENT DRAFT rendered with the exact public Article component, header and footer. */
export default async function PreviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ width?: string; frame?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const db = getDb();
  const [p] = await db.select().from(posts).where(eq(posts.id, id));
  if (!p || p.status === "trashed") notFound();
  const parsed = safeParseDoc(p.draftDoc ?? emptyDoc());
  const doc = parsed.success ? parsed.data : emptyDoc();
  const meta = await buildMeta(db, id, new Date());
  const ids = [...new Set([...collectMediaIds(doc), ...(meta.coverMediaId ? [meta.coverMediaId] : [])])];
  const post: PublishedPost = {
    slug: p.draftSlug ?? p.slug,
    meta: { ...meta, title: meta.title || "Untitled" },
    doc,
    publishedAt: (p.draftPublishedAt ?? p.publishedAt ?? new Date()).toISOString(),
    media: await loadMediaMap(ids),
  };
  const page = (
    <>
      <a href="#main" className="skip-link">Skip to main content</a>
      <SiteHeader />
      <Article post={post} />
      <SiteFooter />
    </>
  );
  if (sp.frame === "1") return page;
  const phone = sp.width === "phone";
  return (
    <div className="pv-root" data-width={phone ? "phone" : "desktop"}>
      <div className="pv-bar" role="toolbar" aria-label="Preview options">
        <Link href={`/admin/posts/${id}/edit/`} className="pv-link">← Back to editor</Link>
        <p className="pv-note">Preview of the current draft{p.status === "published" ? " (not the live page)" : ""}</p>
        <div className="pv-toggle" role="group" aria-label="Preview width">
          <Link href="?width=desktop" aria-current={phone ? undefined : "true"} replace>Desktop</Link>
          <Link href="?width=phone" aria-current={phone ? "true" : undefined} replace>Phone</Link>
        </div>
      </div>
      {phone ? (
        <div className="pv-stage">
          <iframe title="Phone preview (390px wide)" src={`/admin/posts/${id}/preview/?frame=1`} className="pv-phone" width={390} />
        </div>
      ) : (
        page
      )}
    </div>
  );
}
