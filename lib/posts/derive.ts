/** Pure helpers for post settings: derived defaults, validation, revision rules. No server or editor imports. */

export const LIMITS = { title: 300, slug: 120, excerpt: 600, seoTitle: 120, seoDescription: 320, canonical: 2048, alt: 600 } as const;
export const AUTOSAVE_REVISION_INTERVAL_MS = 5 * 60_000;
/** Slugs that would shadow a fixed route; never allowed for a post. */
export const RESERVED_SLUGS = new Set(["admin", "api", "blog", "category", "tag", "author", "media", "portfolio-item", "sitemap.xml", "robots.txt", "_next", "page", "feed", "wp-admin", "wp-content", "wp-json"]);

const AUTO_SLUG_RE = /^untitled-[0-9a-f]{10}$/;

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.slug)
    .replace(/-+$/g, "");
}

export function isValidSlug(s: string): boolean {
  return s.length > 0 && s.length <= LIMITS.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && !RESERVED_SLUGS.has(s);
}

/** A slug that was auto-assigned at creation (`untitled-<hex>`) counts as "not chosen by the author". */
export const isAutoSlug = (s: string) => AUTO_SLUG_RE.test(s);

/** Slug shown as placeholder / used on publish when the author has not typed one. */
export function deriveSlug(title: string): string {
  const s = slugify(title);
  return isValidSlug(s) ? s : "";
}

interface TextNode { type?: string; text?: string; content?: TextNode[] }

function plainText(node: TextNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  return (node.content ?? []).map(plainText).join("");
}

/** First ~`words` words of the first non-empty paragraph. */
export function deriveExcerpt(doc: unknown, words = 30): string {
  const d = doc as TextNode | null;
  for (const n of d?.content ?? []) {
    if (n.type !== "paragraph") continue;
    const t = plainText(n).replace(/\s+/g, " ").trim();
    if (!t) continue;
    const w = t.split(" ");
    return w.length <= words ? t : `${w.slice(0, words).join(" ")}…`;
  }
  return "";
}

export type CanonicalResult = { ok: true; value: string | null } | { ok: false; message: string };

/** Canonical must be an absolute https URL without credentials (empty → none). */
export function validateCanonical(input: string | null | undefined): CanonicalResult {
  const v = (input ?? "").trim();
  if (!v) return { ok: true, value: null };
  if (v.length > LIMITS.canonical) return { ok: false, message: `Keep the canonical URL under ${LIMITS.canonical} characters.` };
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return { ok: false, message: "Enter a full address starting with https://." };
  }
  if (u.protocol !== "https:") return { ok: false, message: "The canonical URL must start with https://." };
  if (u.username || u.password) return { ok: false, message: "The canonical URL must not contain a user name or password." };
  if (!u.hostname.includes(".")) return { ok: false, message: "Enter a full address such as https://example.com/page/." };
  return { ok: true, value: u.toString() };
}

export function validateLength(label: string, value: string | null | undefined, max: number): string | null {
  return value && value.length > max ? `${label} is too long (${value.length}/${max}).` : null;
}

/** An autosave snapshot is taken at most every 5 minutes. */
export function autosaveRevisionDue(lastAutosave: Date | null, now: Date, intervalMs = AUTOSAVE_REVISION_INTERVAL_MS): boolean {
  return !lastAutosave || now.getTime() - lastAutosave.getTime() >= intervalMs;
}

export type RevisionKind = "autosave" | "manual" | "publish";

/** Which revision kind a draft write produces. `null` = update the draft row only. */
export function revisionKindForSave(opts: { manual: boolean; lastAutosave: Date | null; now: Date }): RevisionKind | null {
  if (opts.manual) return "manual";
  return autosaveRevisionDue(opts.lastAutosave, opts.now) ? "autosave" : null;
}

/** "Published · has unpublished changes": the draft moved on since the live revision was cut. */
export function hasUnpublishedChanges(p: { status: string; publishedRevisionId: string | null; draftRevision: number; publishedDraftRevision: number | null }): boolean {
  if (p.status !== "published" || !p.publishedRevisionId) return false;
  return p.draftRevision > (p.publishedDraftRevision ?? 0);
}

/** Next free slug: base, base-2, base-3 … */
export function uniqueSlug(base: string, taken: (s: string) => boolean): string {
  if (!taken(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const c = `${base.slice(0, LIMITS.slug - String(i).length - 1)}-${i}`;
    if (!taken(c)) return c;
  }
  return `${base}-${Date.now().toString(36)}`;
}
