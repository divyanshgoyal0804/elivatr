import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CRAWL_EXCLUDE, ORIGIN, POLITE_DELAY_MS, USER_AGENT } from "./config";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastRequestAt = 0;
/** Sequential politeness gate: resolves once at least POLITE_DELAY_MS passed since the previous call. */
export async function polite(): Promise<void> {
  const wait = lastRequestAt + POLITE_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

export async function politeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  await polite();
  return fetch(url, {
    redirect: "follow",
    ...init,
    headers: { "user-agent": USER_AGENT, ...(init.headers ?? {}) },
  });
}

/** Whitespace-only normalisation: collapse runs, trim. Never alters characters. */
export function normText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function sha1(s: string, len = 8): string {
  return crypto.createHash("sha1").update(s).digest("hex").slice(0, len);
}
export function sha256(buf: Buffer | string): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}
export function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}
export function exists(file: string): boolean {
  return fs.existsSync(file);
}

/** Canonical page URL: same origin, no hash, trailing slash, no tracking params. Returns null when not crawlable. */
export function canonicalUrl(raw: string, base: string = ORIGIN + "/"): string | null {
  let u: URL;
  try {
    u = new URL(raw, base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host !== "elivatr.com") return null;
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid|ref$)/i.test(k)) u.searchParams.delete(k);
  }
  const href = `${ORIGIN}${u.pathname}${u.search}`;
  if (CRAWL_EXCLUDE.some((re) => re.test(href))) return null;
  if (!u.pathname.endsWith("/")) u.pathname += "/";
  return `${ORIGIN}${u.pathname}${u.search}`;
}

export function pageSlug(url: string): string {
  const u = new URL(url);
  const p = u.pathname.replace(/^\/|\/$/g, "");
  let slug = p === "" ? "home" : p.replace(/\//g, "--");
  if (u.search) slug += "--q-" + sha1(u.search, 6);
  return slug.replace(/[^A-Za-z0-9._-]/g, "_");
}

export function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search;
}

export function isoNow(): string {
  return new Date().toISOString();
}
