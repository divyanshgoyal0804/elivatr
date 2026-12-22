/** Integration (elivatr_test): the finalisation claim is atomic, and a claim abandoned for >3 minutes is reclaimable. */
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"] });
process.env.DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test";

type Mods = { db: typeof import("@/lib/db/client"); schema: typeof import("@/lib/db/schema"); svc: typeof import("@/lib/storage/media-service") };
let m: Mods;
const made: string[] = [];

async function row(status: "pending" | "processing", processingAgo?: string) {
  const key = `unit/claim-${Math.random().toString(16).slice(2)}.png`;
  const [r] = await m.db.getDb().insert(m.schema.media).values({ key, kind: "image", mime: "image/png", bytes: 1, status }).returning({ id: m.schema.media.id });
  if (processingAgo) await m.db.getDb().execute((await import("drizzle-orm")).sql`update media set processing_at = now() - ${processingAgo}::interval where id = ${r!.id}`);
  made.push(r!.id);
  return r!.id;
}

beforeAll(async () => {
  m = { db: await import("@/lib/db/client"), schema: await import("@/lib/db/schema"), svc: await import("@/lib/storage/media-service") };
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  await migrate(m.db.getDb(), { migrationsFolder: "drizzle" });
});
afterAll(async () => {
  const { inArray } = await import("drizzle-orm");
  if (made.length) await m.db.getDb().delete(m.schema.media).where(inArray(m.schema.media.id, made));
  await m.db.closeDb();
});

describe("claimForProcessing", () => {
  it("claims a pending row exactly once", async () => {
    const id = await row("pending");
    expect(await m.svc.claimForProcessing(id)).toMatchObject({ id, status: "processing" });
    expect(await m.svc.claimForProcessing(id)).toBeNull();
  });
  it("does not steal a fresh claim (1 minute old)", async () => {
    expect(await m.svc.claimForProcessing(await row("processing", "1 minute"))).toBeNull();
  });
  it("reclaims a processing row abandoned for more than 3 minutes", async () => {
    const id = await row("processing", "4 minutes");
    expect(await m.svc.claimForProcessing(id)).toMatchObject({ id, status: "processing" });
    expect(await m.svc.claimForProcessing(id)).toBeNull(); // and the new claim is fresh again
  });
});
