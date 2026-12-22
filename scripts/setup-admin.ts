/**
 * One-time admin creation.  npm run admin:create [-- --force]
 * Interactive (hidden password input, min 12 chars, confirmed) or env-driven:
 * ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD. There is no default password. Prints no secrets.
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import { randomUUID } from "node:crypto";
import readline from "node:readline";
import { eq } from "drizzle-orm";
import { getAuth, MIN_PASSWORD_LENGTH } from "@/lib/auth/auth";
import { closeDb, getDb } from "@/lib/db/client";
import { account, user } from "@/lib/db/schema";

const FORCE = process.argv.includes("--force");

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const w = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    if (hidden) {
      w._writeToOutput = (s: string) => {
        if (s.includes(question)) w.output.write(s);
        // swallow echoed characters
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const db = getDb();
  const existing = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin")).limit(1);
  if (existing.length && !FORCE) {
    console.error("An admin account already exists. Re-run with --force to create another one.");
    process.exitCode = 1;
    return;
  }

  const envMode = Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
  let email: string, name: string, password: string;
  if (envMode) {
    email = process.env.ADMIN_EMAIL!.trim();
    name = (process.env.ADMIN_NAME ?? "Admin").trim();
    password = process.env.ADMIN_PASSWORD!;
  } else {
    if (!process.stdin.isTTY) {
      console.error("No TTY. Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD for non-interactive use.");
      process.exitCode = 1;
      return;
    }
    email = (await ask("Admin email: ")).trim();
    name = (await ask("Admin name: ")).trim();
    password = await ask("Password (min 12 chars): ", true);
    const confirm = await ask("Confirm password: ", true);
    if (password !== confirm) {
      console.error("Passwords do not match.");
      process.exitCode = 1;
      return;
    }
  }

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Invalid email address.");
  if (!name) throw new Error("Name is required.");
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  if ((await db.select({ id: user.id }).from(user).where(eq(user.email, email.toLowerCase())).limit(1)).length) {
    throw new Error("A user with that email already exists.");
  }

  const ctx = await getAuth().$context;
  const hash = await ctx.password.hash(password);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({ id, name, email: email.toLowerCase(), emailVerified: true, role: "admin" });
    await tx.insert(account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
  });
  console.log(`Admin created: ${email.toLowerCase()}`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : "Failed to create admin.");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
