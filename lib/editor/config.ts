/**
 * Pure editor configuration shared by the schema, the renderer, the editor and the paste cleaner.
 * No React / DOM / server imports here.
 */

/** Stable key → CSS stack. The document stores the KEY; renderer and editor map it to CSS. */
export const FONT_FAMILIES = [
  { key: "grotesk-body", label: "Hanken Grotesk", css: 'var(--font-hanken), "Helvetica Neue", Arial, sans-serif', aliases: ["hanken grotesk"] },
  { key: "grotesk-display", label: "Bricolage Grotesque", css: 'var(--font-bricolage), "Helvetica Neue", Arial, sans-serif', aliases: ["bricolage grotesque"] },
  { key: "serif", label: "Source Serif", css: 'var(--font-source-serif), Georgia, "Times New Roman", serif', aliases: ["source serif 4", "source serif", "georgia", "garamond", "palatino", "book antiqua"] },
  { key: "humanist", label: "Inter", css: 'var(--font-inter), "Helvetica Neue", Arial, sans-serif', aliases: ["inter"] },
  { key: "mono", label: "JetBrains Mono", css: 'var(--font-jetbrains-mono), ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace', aliases: ["jetbrains mono", "courier new", "courier", "consolas", "menlo", "monaco", "lucida console"] },
  { key: "slab", label: "Bitter", css: 'var(--font-bitter), Rockwell, "Courier New", serif', aliases: ["bitter", "rockwell", "roboto slab"] },
] as const;

export type FontKey = (typeof FONT_FAMILIES)[number]["key"];
export const FONT_KEYS = FONT_FAMILIES.map((f) => f.key) as unknown as [FontKey, ...FontKey[]];

export function fontCss(key: string | null | undefined): string | undefined {
  return FONT_FAMILIES.find((f) => f.key === key)?.css;
}

/** Best-effort mapping of a CSS font-family list (from pasted/parsed HTML) to an allowed key. */
export function fontKeyFromCss(css: string | null | undefined): FontKey | null {
  if (!css) return null;
  const names = css.split(",").map((s) => s.trim().replace(/^['"]|['"]$/g, "").toLowerCase());
  const direct = FONT_FAMILIES.find((f) => css.includes(f.css.split(",")[0]!));
  if (direct) return direct.key;
  for (const n of names) {
    const hit = FONT_FAMILIES.find((f) => (f.aliases as readonly string[]).includes(n) || f.label.toLowerCase() === n);
    if (hit) return hit.key;
    if (n === "monospace") return "mono";
    if (n === "serif") return "serif";
  }
  return null;
}

export const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 72] as const;
export const FONT_SIZE_MIN = 8;
export const FONT_SIZE_MAX = 144;
/** The body size used by the article typography (1.0625rem). Shown when no explicit size is set. */
export const DEFAULT_FONT_SIZE = 17;

export function nearestFontSize(px: number): number {
  return FONT_SIZES.reduce((best, s) => (Math.abs(s - px) < Math.abs(best - px) ? s : best), FONT_SIZES[0] as number);
}

export const LINE_HEIGHTS = ["1", "1.15", "1.5", "2", "2.5"] as const;
export const LINE_HEIGHT_MIN = 0.8;
export const LINE_HEIGHT_MAX = 5;

export const INDENT_MAX = 8;
export const INDENT_REM = 2;

export const TEXT_COLORS = [
  { value: "#2D2D2D", label: "Ink" },
  { value: "#E31E27", label: "Red" },
  { value: "#000000", label: "Black" },
  { value: "#6B6B6B", label: "Grey" },
  { value: "#1D4ED8", label: "Blue" },
  { value: "#0E7C3A", label: "Green" },
  { value: "#B45309", label: "Amber" },
  { value: "#7C3AED", label: "Violet" },
] as const;

export const HIGHLIGHT_COLORS = [
  { value: "#C1F915", label: "Lime" },
  { value: "#FFF176", label: "Yellow" },
  { value: "#FFD6A5", label: "Peach" },
  { value: "#FFC9DE", label: "Pink" },
  { value: "#BFE3FF", label: "Sky" },
  { value: "#E3D4FF", label: "Lilac" },
] as const;

export const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\))$/i;
export const FONT_SIZE_RE = /^\d{1,3}px$/;
export const LINE_HEIGHT_RE = /^\d(\.\d{1,3})?$/;

export function isValidFontSize(v: string): boolean {
  if (!FONT_SIZE_RE.test(v)) return false;
  const n = parseInt(v, 10);
  return n >= FONT_SIZE_MIN && n <= FONT_SIZE_MAX;
}
export function isValidLineHeight(v: string): boolean {
  if (!LINE_HEIGHT_RE.test(v)) return false;
  const n = parseFloat(v);
  return n >= LINE_HEIGHT_MIN && n <= LINE_HEIGHT_MAX;
}

/** Link href rule (single source of truth, used by schema, Link extension and the link dialog). */
export const SAFE_HREF_RE = /^(https?:\/\/|mailto:|tel:|\/(?![\/\\])|#)/i;
export function isSafeHref(href: string): boolean {
  return SAFE_HREF_RE.test(href.trim());
}

/** Text style presets. Documented in lib/editor/presets.ts. */
export const PRESET_IDS = ["title", "heading", "subheading", "minor", "body", "small", "quote"] as const;
export type PresetId = (typeof PRESET_IDS)[number];
