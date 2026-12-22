/**
 * Orphan media cleanup. Dry-run by default; pass --apply to delete.
 *   - 'pending' uploads older than 24h and every 'failed' row (objects + multipart aborted)
 *   - 'ready' media referenced by NO post (draft, cover/og, or any revision) and older than 7 days
 * Site assets (source_ref "site:…") and imported media are never touched.
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db/client";
import { media } from "@/lib/db/schema";
import { discardMedia } from "@/lib/storage/media-service";
import { findReferencedMediaIds } from "@/lib/storage/media-access";

const DAY = 24 * 60 * 60 * 1000;

async function main() {
  const apply = process.argv.includes("--apply");
  const db = getDb();
  const now = Date.now();
  const stale = await db.select().from(media).where(or(eq(media.status, "failed"), and(eq(media.status, "pending"), lt(media.createdAt, new Date(now - DAY))), and(eq(media.status, "processing"), lt(media.createdAt, new Date(now - DAY)))));
  const readyOld = await db.select().from(media).where(and(eq(media.status, "ready"), isNull(media.sourceRef), lt(media.createdAt, new Date(now - 7 * DAY))));
  const referenced = await findReferencedMediaIds();
  const orphans = readyOld.filter((m) => !referenced.has(m.id));
  const targets = [...stale.map((m) => ({ m, why: m.status === "failed" ? "failed" : "pending>24h" })), ...orphans.map((m) => ({ m, why: "unreferenced>7d" }))];
  console.log(`${apply ? "APPLY" : "DRY-RUN"}: ${targets.length} item(s)`);
  let bytes = 0;
  for (const { m, why } of targets) {
    bytes += m.bytes;
    console.log(`  ${apply ? "delete" : "would delete"} ${m.id} ${m.kind} ${m.bytes}B [${why}] ${m.key}`);
    if (apply) await discardMedia(m);
  }
  console.log(`${apply ? "Deleted" : "Would free"} ${(bytes / 1024 / 1024).toFixed(2)} MB.${apply ? "" : " Re-run with --apply to delete."}`);
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
