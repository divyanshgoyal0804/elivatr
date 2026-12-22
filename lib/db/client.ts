import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let client: ReturnType<typeof postgres> | undefined;

export function getDb() {
  client ??= postgres(process.env.DATABASE_URL ?? "", { max: 10 });
  return drizzle(client, { schema });
}
