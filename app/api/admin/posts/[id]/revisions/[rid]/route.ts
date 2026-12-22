import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { media, postRevisions, posts } from "@/lib/db/schema";
import { collectMediaIds, parseDoc } from "@/lib/editor/schema";
import { buildMeta, recordRevisionMedia } from "@/lib/posts/publish";
import { inArray } from "drizzle-orm";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const ids = z.object({ id: z.string().uuid(), rid: z.string().uuid() });
const nf = () => Response.json({ error: { code: "not_found", message: "Revision not found." } }, { status: 404, headers: NO_STORE });

/** GET → one revision with its document and the media dimensions needed to render it read-only. */
export const GET = withAdminApi(async (_s, _req: Request, ctx: { params: Promise<{ id: string; rid: string }> }) => {
  const p = ids.safeParse(await ctx.params);
  if (!p.success) return nf();
  const db = getDb();
  const [r] = await db.select().from(postRevisions).where(and(eq(postRevisions.id, p.data.rid), eq(postRevisions.postId, p.data.id)));
  if (!r) return nf();
  const doc = parseDoc(r.doc);
  const mids = [...new Set([...collectMediaIds(doc), ...(r.meta.coverMediaId ? [r.meta.coverMediaId] : [])])];
  const dims = mids.length ? await db.select({ id: media.id, width: media.width, height: media.height, mime: media.mime, variants: media.variants }).from(media).where(inArray(media.id, mids)) : [];
  return Response.json(
    {
      id: r.id, kind: r.kind, createdAt: r.createdAt.toISOString(), meta: r.meta, doc,
      media: Object.fromEntries(dims.map((d) => [d.id, { width: d.width, height: d.height, mime: d.mime, variants: Object.values((d.variants ?? {}) as Record<string, { width: number }>).map((v) => v.width).sort((a, b) => a - b) }])),
    },
    { headers: NO_STORE },
  );
});

/**
 * POST → restore this revision as the new DRAFT (title, body, excerpt, cover, SEO). Creates a `manual` revision, bumps
 * the draft revision, and never publishes. The previous draft stays available as the revision list's older entries
 * (a `manual` snapshot of it is taken first).
 */
export const POST = withAdminApi(async (session, _req: Request, ctx: { params: Promise<{ id: string; rid: string }> }) => {
  const p = ids.safeParse(await ctx.params);
  if (!p.success) return nf();
  const db = getDb();
  const out = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(postRevisions).where(and(eq(postRevisions.id, p.data.rid), eq(postRevisions.postId, p.data.id)));
    const [cur] = await tx.select().from(posts).where(eq(posts.id, p.data.id)).for("update");
    if (!r || !cur || cur.status === "trashed") return null;
    const doc = parseDoc(r.doc);
    const now = new Date();
    const safe = async (mid: string | null) => {
      if (!mid) return null;
      const [m] = await tx.select({ id: media.id }).from(media).where(eq(media.id, mid));
      return m?.id ?? null;
    };
    // keep what is being replaced
    if (cur.draftDoc) {
      const prev = await buildMeta(tx as unknown as Parameters<typeof buildMeta>[0], cur.id, now);
      const [pr] = await tx.insert(postRevisions).values({ postId: cur.id, doc: cur.draftDoc, docVersion: cur.docVersion, meta: prev, kind: "manual", createdBy: session.user.id }).returning({ id: postRevisions.id });
      await recordRevisionMedia(tx as unknown as Parameters<typeof buildMeta>[0], pr!.id, parseDoc(cur.draftDoc), prev);
    }
    await tx
      .update(posts)
      .set({
        title: r.meta.title, draftDoc: doc, docVersion: r.docVersion, excerpt: r.meta.excerpt, coverMediaId: await safe(r.meta.coverMediaId), coverAlt: r.meta.coverAlt,
        ogImageMediaId: await safe(r.meta.ogImageMediaId), seoTitle: r.meta.seoTitle, seoDescription: r.meta.seoDescription, canonical: r.meta.canonical,
        draftUpdatedAt: now, updatedAt: now, draftRevision: sql`${posts.draftRevision} + 1`,
      })
      .where(eq(posts.id, cur.id));
    const meta = await buildMeta(tx as unknown as Parameters<typeof buildMeta>[0], cur.id, now);
    const [nr] = await tx.insert(postRevisions).values({ postId: cur.id, doc, docVersion: r.docVersion, meta, kind: "manual", createdBy: session.user.id }).returning({ id: postRevisions.id });
    await recordRevisionMedia(tx as unknown as Parameters<typeof buildMeta>[0], nr!.id, doc, meta);
    return { revisionId: nr!.id };
  });
  if (!out) return nf();
  return Response.json({ restored: true, ...out }, { headers: NO_STORE });
});
