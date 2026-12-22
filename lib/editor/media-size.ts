/**
 * Shared sizing rules for media (editor, preview and public renderer all use these, so they never disagree).
 *
 *   stored  width + widthUnit ("px" | "%")           what the author chose
 *   rendered width: min(stored, 100% of the column)   never wider than the column
 *   height  follows the image's own aspect ratio unless the author unlocked it and set a custom frame (`ratio`)
 *   <640px  wrapped (floated) media un-floats and spans the column up to its stored width — attrs keep desktop values
 */
export const MEDIA_MIN_PX = 48;
export const MEDIA_MIN_PCT = 5;
export const WRAP_BREAKPOINT = 640;

export interface MediaSizeAttrs {
  width?: number | null;
  widthUnit?: string | null;
  ratio?: number | null;
  aspectLocked?: boolean | null;
  fit?: string | null;
  focal?: { x: number; y: number } | null;
}

/** CSS custom properties consumed by `.doc-media` in styles/article.css. */
export function mediaCssVars(a: MediaSizeAttrs, naturalWidth?: number | null): Record<string, string> {
  const vars: Record<string, string> = {};
  const unit = a.widthUnit === "px" ? "px" : "%";
  if (typeof a.width === "number" && a.width > 0) {
    vars["--w"] = unit === "px" ? `min(${round(a.width)}px, 100%)` : `${round(Math.min(a.width, 100))}%`;
    vars["--wm"] = unit === "px" ? `min(${round(a.width)}px, 100%)` : "100%";
  } else if (naturalWidth && naturalWidth > 0) {
    vars["--w"] = `min(${naturalWidth}px, 100%)`;
    vars["--wm"] = vars["--w"];
  } else {
    vars["--w"] = "100%";
    vars["--wm"] = "100%";
  }
  if (a.aspectLocked === false && typeof a.ratio === "number" && a.ratio > 0) {
    vars["--ratio"] = String(round(a.ratio, 4));
    vars["--fit"] = a.fit === "contain" ? "contain" : "cover";
    const f = a.focal;
    vars["--fx"] = `${round((f?.x ?? 0.5) * 100)}%`;
    vars["--fy"] = `${round((f?.y ?? 0.5) * 100)}%`;
  }
  return vars;
}

export function mediaClassNames(a: { align?: string | null; wrap?: boolean | null; layout?: string | null; aspectLocked?: boolean | null; ratio?: number | null }): string {
  const align = a.align === "left" || a.align === "right" ? a.align : "center";
  const cls = ["doc-media", `doc-media--${align}`];
  if (a.layout === "inline") cls.push("doc-media--inline");
  else if (a.wrap && align !== "center") cls.push("doc-media--wrap");
  if (a.aspectLocked === false && typeof a.ratio === "number") cls.push("doc-media--frame");
  return cls.join(" ");
}

export const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
export const pxToPct = (px: number, column: number) => (column > 0 ? round((px / column) * 100) : 100);
export const pctToPx = (pct: number, column: number) => Math.round((pct / 100) * column);
export const clampWidth = (v: number, unit: "px" | "%", column: number) =>
  unit === "%" ? Math.min(100, Math.max(MEDIA_MIN_PCT, v)) : Math.min(Math.max(column, MEDIA_MIN_PX), Math.max(MEDIA_MIN_PX, v));

/** Width/unit that Reset applies: natural size, or "fit to column" when the original is wider than the column. */
export function resetSize(naturalWidth: number | null, column: number): { width: number; widthUnit: "px" | "%" } {
  if (!naturalWidth || naturalWidth > column) return { width: 100, widthUnit: "%" };
  return { width: naturalWidth, widthUnit: "px" };
}

/** srcset helper: variant widths (px) ascending + original. */
export function pickSrcset(id: string, variants: readonly number[] | undefined, naturalWidth: number | null | undefined, url: (id: string, v?: string) => string) {
  const ws = [...(variants ?? [])].sort((a, b) => a - b);
  const entries = ws.map((w) => `${url(id, `w${w}`)} ${w}w`);
  if (naturalWidth && !ws.includes(naturalWidth)) entries.push(`${url(id)} ${naturalWidth}w`);
  const src = ws.length ? url(id, `w${ws.find((w) => w >= 960) ?? ws[ws.length - 1]}`) : url(id);
  return { src, srcset: entries.length > 1 ? entries.join(", ") : undefined };
}
