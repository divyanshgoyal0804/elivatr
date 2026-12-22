import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { withAdminApi } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { authors, categories, tags } from "@/lib/db/schema";
import { slugify } from "@/lib/posts/derive";
import { readTextLimited } from "@/lib/security/body";
import type { TaxonomyDto } from "@/lib/posts/settings-types";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAdminApi(async () => {
  const db = getDb();
  const [c, t, a] = await Promise.all([
    db.select({ id: categories.id, slug: categories.slug, name: categories.name }).from(categories).orderBy(asc(categories.name)),
    db.select({ slug: tags.slug, name: tags.name }).from(tags).orderBy(asc(tags.name)),
    db.select({ slug: authors.slug, name: authors.displayName }).from(authors).orderBy(asc(authors.displayName)),
  ]);
  return Response.json({ categories: c, tags: t, authors: a } satisfies TaxonomyDto, { headers: NO_STORE });
});

/** POST { name } → creates (or returns the existing) category. */
export const POST = withAdminApi(async (_s, req: Request) => {
  let raw: unknown;
  try {
    raw = JSON.parse((await readTextLimited(req, 2048)) || "{}");
  } catch {
    return Response.json({ error: { code: "bad_json", message: "Request body must be JSON." } }, { status: 400, headers: NO_STORE });
  }
  const parsed = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(raw);
  if (!parsed.success) return Response.json({ error: { code: "invalid", message: "Enter a category name." } }, { status: 422, headers: NO_STORE });
  const db = getDb();
  const slug = slugify(parsed.data.name) || "category";
  const [row] = await db.insert(categories).values({ slug, name: parsed.data.name }).onConflictDoNothing().returning();
  const existing = row ?? (await db.select().from(categories).where(eq(categories.slug, slug)))[0]!;
  return Response.json({ id: existing.id, slug: existing.slug, name: existing.name }, { status: row ? 201 : 200, headers: NO_STORE });
});
