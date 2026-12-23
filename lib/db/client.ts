import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;
const g = globalThis as unknown as { __elivatrDb?: Db; __elivatrPg?: ReturnType<typeof postgres> };

/** Single lazily-created drizzle instance (cached on globalThis so dev HMR does not leak pools). */
export function getDb(): Db {
  if (!g.__elivatrDb) {
    // Serverless: every warm instance holds its own pool, so keep it small there (DB_POOL_MAX overrides). Behind a transaction-mode pooler
    // that lacks protocol-level prepared statements (Supabase :6543, older PgBouncer) set DB_PREPARE=false.
    const max = Number(process.env.DB_POOL_MAX) > 0 ? Number(process.env.DB_POOL_MAX) : process.env.VERCEL ? 3 : 10;
    g.__elivatrPg = postgres(getEnv().DATABASE_URL, { max, prepare: process.env.DB_PREPARE !== "false" });
    g.__elivatrDb = drizzle(g.__elivatrPg, { schema });
  }
  return g.__elivatrDb;
}

export async function closeDb(): Promise<void> {
  await g.__elivatrPg?.end({ timeout: 5 });
  g.__elivatrDb = undefined;
  g.__elivatrPg = undefined;
}
