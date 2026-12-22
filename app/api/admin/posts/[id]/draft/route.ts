import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { postRevisions, posts } from "@/lib/db/schema";
import { assertEditorCompatible } from "@/lib/editor/pm-check";
import { DOC_SCHEMA_VERSION, docSchema } from "@/lib/editor/schema";
import { revisionKindForSave } from "@/lib/posts/derive";
import { buildMeta, recordRevisionMedia } from "@/lib/posts/publish";
import { applySettings, loadDraft } from "@/lib/posts/settings";
import { settingsPatchSchema } from "@/lib/posts/settings-types";
import { BodyTooLarge, readTextLimited } from "@/lib/security/body";

export const dynamic = "force-dynamic";

const MAX_BODY = 8 * 1024 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

const bodySchema = z.object({
  title: z.string().max(300),
  doc: docSchema,
  /** Revision the client last saw. REQUIRED: a write without it could silently overwrite someone else's work. */
  baseRevision: z.number().int().min(0),
  /** Explicit save (Cmd/Ctrl+S) → a `manual` revision. */
  manual: z.boolean().optional(),
  /** Echoed back so the client can ignore responses that arrive out of order. */
  clientSeq: z.number().int().min(0).optional(),
  settings: settingsPatchSchema.optional(),
});

const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>) =>
  Response.json({ error: { code, message, ...extra } }, { status, headers: NO_STORE });

const uuidOk = (id: string) => z.string().uuid().safeParse(id).success;

/** GET → the latest server draft (used by "Load latest" after a conflict). */
export const GET = withAdminApi(async (_s, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  if (!uuidOk(id)) return fail(404, "not_found", "Post not found.");
  const db = getDb();
  const [p] = await db.select().from(posts).where(eq(posts.id, id));
  if (!p || p.status === "trashed") return fail(404, "not_found", "Post not found.");
  return Response.json(await loadDraft(db, p), { headers: NO_STORE });
});

/**
 * PUT /api/admin/posts/:id/draft/  { title, doc, baseRevision, settings?, manual?, clientSeq? }
 *   → { draftRevision, savedAt, clientSeq, fieldErrors? }
 * (POST is accepted too: navigator.sendBeacon can only POST.)
 * Validates the doc with the shared schema AND the editor's real ProseMirror schema, stores it as the working draft,
 * and never touches the published revision. Revisions: `manual` on explicit saves, `autosave` at most every 5 minutes.
 */
const save = withAdminApi(async (session, req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  if (!uuidOk(id)) return fail(404, "not_found", "Post not found.");
  let raw: unknown;
  try {
    raw = JSON.parse(await readTextLimited(req, MAX_BODY));
  } catch (e) {
    if (e instanceof BodyTooLarge) return fail(413, "too_large", "This article is too large to save.");
    return fail(400, "bad_json", "Request body must be JSON.");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    const missingBase = parsed.error.issues.some((i) => i.path[0] === "baseRevision");
    return fail(missingBase ? 400 : 422, missingBase ? "base_revision_required" : "invalid_doc", missingBase ? "baseRevision is required." : "The document contains content the editor does not support.", {
      issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  const { title, doc, baseRevision, manual, clientSeq, settings } = parsed.data;
  try {
    assertEditorCompatible(doc);
  } catch {
    return fail(422, "invalid_doc", "The document does not match the editor schema.");
  }
  const db = getDb();
  const now = new Date();
  type Outcome = { kind: "ok"; rev: number; fieldErrors: Record<string, string> } | { kind: "missing" } | { kind: "conflict"; rev: number };
  const out = await db.transaction(async (tx): Promise<Outcome> => {
    const [cur] = await tx.select().from(posts).where(eq(posts.id, id)).for("update");
    if (!cur || cur.status === "trashed") return { kind: "missing" };
    if (cur.draftRevision !== baseRevision) return { kind: "conflict", rev: cur.draftRevision };
    const applied = settings ? await applySettings(tx as unknown as Parameters<typeof applySettings>[0], cur, settings) : { set: {}, errors: {} };
    const [row] = await tx
      .update(posts)
      .set({
        ...applied.set,
        title: title.trim(),
        draftDoc: doc,
        docVersion: DOC_SCHEMA_VERSION,
        draftUpdatedAt: now,
        updatedAt: now,
        draftRevision: sql`${posts.draftRevision} + 1`,
      })
      .where(and(eq(posts.id, id), ne(posts.status, "trashed"), eq(posts.draftRevision, baseRevision)))
      .returning({ draftRevision: posts.draftRevision });
    if (!row) return { kind: "conflict", rev: cur.draftRevision };
    const [last] = await tx.select({ at: postRevisions.createdAt }).from(postRevisions).where(and(eq(postRevisions.postId, id), eq(postRevisions.kind, "autosave"))).orderBy(desc(postRevisions.createdAt)).limit(1);
    const kind = revisionKindForSave({ manual: !!manual, lastAutosave: last?.at ?? null, now });
    if (kind) {
      const meta = await buildMeta(tx as unknown as Parameters<typeof buildMeta>[0], id, now);
      const [rev] = await tx.insert(postRevisions).values({ postId: id, doc, docVersion: DOC_SCHEMA_VERSION, meta, kind, createdBy: session.user.id }).returning({ id: postRevisions.id });
      await recordRevisionMedia(tx as unknown as Parameters<typeof buildMeta>[0], rev!.id, doc, meta);
    }
    return { kind: "ok", rev: row.draftRevision, fieldErrors: applied.errors };
  });
  if (out.kind === "missing") return fail(404, "not_found", "Post not found.");
  if (out.kind === "conflict") return fail(409, "conflict", "This draft was changed elsewhere. Reload to get the latest version.", { draftRevision: out.rev, clientSeq });
  return Response.json(
    { draftRevision: out.rev, savedAt: now.toISOString(), clientSeq, ...(Object.keys(out.fieldErrors).length ? { fieldErrors: out.fieldErrors } : {}) },
    { headers: NO_STORE },
  );
});

export const PUT = save;
export const POST = save;
