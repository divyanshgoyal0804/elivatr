import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { assertEditorCompatible } from "@/lib/editor/pm-check";
import { DOC_SCHEMA_VERSION, docSchema } from "@/lib/editor/schema";

export const dynamic = "force-dynamic";

const MAX_BODY = 8 * 1024 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

const bodySchema = z.object({
  title: z.string().max(300),
  doc: docSchema,
  /** Revision the client last saw. Task 12 extends this into full conflict handling. */
  baseRevision: z.number().int().min(0).optional(),
});

const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>) =>
  Response.json({ error: { code, message, ...extra } }, { status, headers: NO_STORE });

/**
 * PUT /api/admin/posts/:id/draft/  { title, doc, baseRevision }  →  { draftRevision, savedAt }
 * Validates the doc with the shared schema AND against the editor's real ProseMirror schema, then stores it
 * as the post's working draft. Never touches the published revision.
 */
export const PUT = withAdminApi(async (_session, req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(404, "not_found", "Post not found.");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return fail(413, "too_large", "This article is too large to save.");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail(400, "bad_json", "Request body must be JSON.");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return fail(422, "invalid_doc", "The document contains content the editor does not support.", {
      issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  const { title, doc, baseRevision } = parsed.data;
  try {
    assertEditorCompatible(doc);
  } catch {
    return fail(422, "invalid_doc", "The document does not match the editor schema.");
  }
  const db = getDb();
  const now = new Date();
  const [row] = await db
    .update(posts)
    .set({
      title: title.trim(),
      draftDoc: doc,
      docVersion: DOC_SCHEMA_VERSION,
      draftUpdatedAt: now,
      updatedAt: now,
      draftRevision: sql`${posts.draftRevision} + 1`,
    })
    .where(and(eq(posts.id, id), ne(posts.status, "trashed"), baseRevision === undefined ? undefined : eq(posts.draftRevision, baseRevision)))
    .returning({ draftRevision: posts.draftRevision });
  if (!row) {
    const [cur] = await db.select({ draftRevision: posts.draftRevision, status: posts.status }).from(posts).where(eq(posts.id, id));
    if (!cur || cur.status === "trashed") return fail(404, "not_found", "Post not found.");
    return fail(409, "conflict", "This draft was changed elsewhere. Reload to get the latest version.", { draftRevision: cur.draftRevision });
  }
  return Response.json({ draftRevision: row.draftRevision, savedAt: now.toISOString() }, { headers: NO_STORE });
});
