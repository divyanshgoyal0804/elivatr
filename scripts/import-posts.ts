/**
 * Idempotent import of content/import/posts.json into Postgres + object storage.
 *   npm run import:posts            (re-runnable; skips posts edited in the CMS unless --force)
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { eq, sql } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db/client";
import { authors, categories, media, postTags, posts, tags } from "@/lib/db/schema";
import { decode, htmlToDoc } from "@/lib/editor/html-to-doc";
import { publishPost } from "@/lib/posts/publish";
import { ensureBucket, putObject } from "@/lib/storage/s3";

const ROOT = process.cwd();
const FORCE = process.argv.includes("--force");

interface ImportedPost {
  title: string; slug: string; path: string; date: string; modified: string;
  author: { name: string; slug: string };
  categories: Array<{ name: string; slug: string }>;
  tags: Array<{ name: string; slug: string }>;
  excerpt: string; bodyHtml: string;
  featuredImage: { src: string; alt: string | null; localPath: string; assetId: string } | null;
  inlineMedia: Array<{ src: string; alt: string; width: number; height: number; localPath: string; assetId: string }>;
  seo: { title?: string; description?: string; canonical?: string };
}

const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" };

function findOriginal(localPath: string): { file: string; ext: string } | null {
  const base = path.basename(localPath, path.extname(localPath));
  const dir = path.join(ROOT, "content/source/assets-original");
  const hit = fs.readdirSync(dir).find((f) => path.basename(f, path.extname(f)) === base);
  if (hit) return { file: path.join(dir, hit), ext: path.extname(hit).toLowerCase() };
  const opt = path.join(ROOT, "public", localPath);
  return fs.existsSync(opt) ? { file: opt, ext: path.extname(opt).toLowerCase() } : null;
}

const mediaCache = new Map<string, string>();
async function ensureMedia(assetId: string, localPath: string): Promise<string> {
  const cached = mediaCache.get(assetId);
  if (cached) return cached;
  const db = getDb();
  const [existing] = await db.select({ id: media.id }).from(media).where(eq(media.sourceRef, assetId)).limit(1);
  if (existing) { mediaCache.set(assetId, existing.id); return existing.id; }
  const orig = findOriginal(localPath);
  if (!orig) throw new Error(`no source file for ${localPath}`);
  const buf = fs.readFileSync(orig.file);
  const meta = await sharp(buf).metadata();
  const key = `imported/${assetId}/${path.basename(orig.file)}`;
  await putObject(key, buf, MIME[orig.ext] ?? "application/octet-stream");
  const [row] = await db
    .insert(media)
    .values({ key, kind: "image", mime: MIME[orig.ext] ?? "application/octet-stream", bytes: buf.length, width: meta.width ?? null, height: meta.height ?? null, status: "ready", sourceRef: assetId })
    .onConflictDoUpdate({ target: media.sourceRef, set: { key } })
    .returning({ id: media.id });
  mediaCache.set(assetId, row!.id);
  console.log(`  media ${assetId} → ${row!.id} (${meta.width}×${meta.height})`);
  return row!.id;
}

const ist = (s: string) => new Date(`${s}+05:30`); // WordPress dates are site-local (IST)

async function upsertTerm<T extends typeof categories | typeof tags>(table: T, slug: string, name: string): Promise<string> {
  const db = getDb();
  const [row] = await db.insert(table).values({ slug, name } as never).onConflictDoUpdate({ target: table.slug, set: { name } as never }).returning({ id: table.id });
  return row!.id;
}

async function main() {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "content/import/posts.json"), "utf8")) as { posts: ImportedPost[] };
  await ensureBucket();
  const db = getDb();
  for (const p of data.posts) {
    console.log(`post ${p.slug}`);
    const [existing] = await db.select().from(posts).where(eq(posts.slug, p.slug)).limit(1);
    if (existing && existing.draftRevision > 0 && !FORCE) {
      console.log("  edited in the CMS since import — skipped (use --force to overwrite)");
      continue;
    }
    const [author] = await db.insert(authors).values({ slug: p.author.slug, displayName: p.author.name }).onConflictDoUpdate({ target: authors.slug, set: { displayName: p.author.name } }).returning({ id: authors.id });
    const cat = p.categories[0];
    const categoryId = cat ? await upsertTerm(categories, cat.slug, cat.name) : null;
    const tagIds = [];
    for (const t of p.tags) tagIds.push(await upsertTerm(tags, t.slug, t.name));

    const byUrl = new Map(p.inlineMedia.map((m) => [m.src, m]));
    const doc = await htmlToDoc(p.bodyHtml, async (img) => {
      const m = byUrl.get(img.src);
      if (!m) throw new Error(`unmapped body image ${img.src}`);
      return ensureMedia(m.assetId, m.localPath);
    });
    const coverId = p.featuredImage ? await ensureMedia(p.featuredImage.assetId, p.featuredImage.localPath) : null;

    const values = {
      slug: p.slug,
      title: p.title,
      status: "draft" as const,
      draftDoc: doc,
      docVersion: 1,
      authorId: author!.id,
      categoryId,
      excerpt: p.excerpt,
      coverMediaId: coverId,
      coverAlt: p.featuredImage?.alt ?? null,
      seoTitle: p.seo.title ?? null,
      seoDescription: p.seo.description ? decode(p.seo.description) : null,
      canonical: p.seo.canonical ?? null,
      ogImageMediaId: coverId,
      legacyPath: p.path,
      publishedAt: ist(p.date),
      draftUpdatedAt: ist(p.modified),
      updatedAt: ist(p.modified),
      createdAt: ist(p.date),
    };
    const [row] = existing
      ? await db.update(posts).set(values).where(eq(posts.id, existing.id)).returning({ id: posts.id })
      : await db.insert(posts).values(values).returning({ id: posts.id });
    const postId = row!.id;
    await db.delete(postTags).where(eq(postTags.postId, postId));
    for (const tagId of tagIds) await db.insert(postTags).values({ postId, tagId });
    await publishPost(postId, { createdBy: "import", publishedAt: ist(p.date), modifiedAt: ist(p.modified) });
    console.log(`  published ${p.path} (${doc.content.length} blocks)`);
  }
  // keep only the latest publish revision per post to keep re-runs from piling up
  await db.execute(sql`delete from post_revisions r using posts p where r.post_id = p.id and r.kind = 'publish' and r.created_by = 'import' and r.id <> p.published_revision_id`);
  await closeDb();
}

main().catch((e) => { console.error(e); process.exit(1); });
