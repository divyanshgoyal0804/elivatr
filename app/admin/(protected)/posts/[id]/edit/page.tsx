import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EditorLoader } from "@/components/admin/editor/editor-loader";
import { loadSettings } from "@/lib/posts/settings";
import { hasUnpublishedChanges } from "@/lib/posts/derive";
import { requireAdmin } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { emptyDoc, safeParseDoc } from "@/lib/editor/schema";

export const dynamic = "force-dynamic";
// robots noindex/nofollow/nocache is set for all of /admin by app/admin/layout.tsx
export const metadata: Metadata = { title: "Edit post · Elivatr admin" };

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [post] = await getDb().select().from(posts).where(eq(posts.id, id));
  if (!post || post.status === "trashed") notFound();
  const parsed = safeParseDoc(post.draftDoc ?? emptyDoc());
  const doc = parsed.success && parsed.data.content.length ? parsed.data : { type: "doc" as const, content: [{ type: "paragraph" as const }] };
  const isEmpty = !post.title && doc.content.length === 1 && doc.content[0]!.type === "paragraph" && !doc.content[0]!.content?.length;
  return (
    <EditorLoader
      post={{
        id: post.id, title: post.title, status: post.status, draftRevision: post.draftRevision, doc, isNew: isEmpty,
        settings: await loadSettings(getDb(), post), slug: post.slug, hasUnpublishedChanges: hasUnpublishedChanges(post),
        draftUpdatedAt: post.draftUpdatedAt.toISOString(), adminName: session.user.name,
      }}
    />
  );
}
