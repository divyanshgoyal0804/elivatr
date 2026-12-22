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
    g.__elivatrPg = postgres(getEnv().DATABASE_URL, { max: 10 });
    g.__elivatrDb = drizzle(g.__elivatrPg, { schema });
  }
  return g.__elivatrDb;
}

export async function closeDb(): Promise<void> {
  await g.__elivatrPg?.end({ timeout: 5 });
  g.__elivatrDb = undefined;
  g.__elivatrPg = undefined;
}
