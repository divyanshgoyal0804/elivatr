/** Raw in-page captures (shape produced by browser/extract.js) and manifest types. */
export interface RawBlock {
  order: number;
  selector: string;
  tag: string;
  text: string;
  href?: string;
  hrefAbs?: string;
  ariaLabel?: string;
  title?: string;
  ctx: string;
  classes: string;
  visible: boolean;
  textTransform?: string;
  renderedText?: string;
  role: string;
  clone: string;
  attr?: string;
  emptyLink?: boolean;
  hasImage?: boolean;
  host?: string;
}
export interface RawMedia {
  order: number;
  kind: "img" | "video" | "embed" | "background" | "inline-svg" | "icon" | "social-image" | "file-link" | "lightbox-target";
  selector: string;
  candidates: string[];
  srcsetBest?: { url: string; w: number } | null;
  alt: string | null;
  title?: string;
  width?: number;
  height?: number;
  href?: string;
  hrefAbs?: string;
  caption?: string;
  linkText?: string;
  poster?: string;
  svg?: string;
  sizes?: string;
  ctx: string;
  visible: boolean;
  clone: string;
  classes?: string;
}
export interface RawLink {
  href: string | null;
  abs: string | null;
  text: string;
  ariaLabel?: string;
  target?: string;
  rel?: string;
  ctx: string;
  visible: boolean;
  selector: string;
  hasPopup?: string;
  expanded?: string;
  dataAttrs?: Record<string, string | null>;
}
export interface RawForm {
  selector: string;
  action: string | null;
  actionAbs: string;
  method: string | null;
  enctype: string | null;
  id?: string;
  classes: string;
  fields: Array<{
    tag: string;
    type?: string;
    name?: string;
    id?: string;
    placeholder?: string;
    required?: boolean;
    label?: string;
    accept?: string;
    options?: Array<{ value: string; text: string }>;
  }>;
  visible: boolean;
}
export interface SeoData {
  url: string;
  title: string;
  lang: string | null;
  description: string | null;
  robots: string | null;
  canonical: string | null;
  themeColor: string | null;
  og: Record<string, string | string[] | null>;
  twitter: Record<string, string | null>;
  other: Record<string, string | null>;
  jsonLd: unknown[];
  alternates: Array<{ type: string | null; hreflang: string | null; href: string | null; title: string | null }>;
  h1: string[];
  status?: number;
  finalUrl?: string;
}
export interface RevealRecord {
  kind: string;
  selector: string;
  text: string;
  /** keys (selector||text||href#occ) that became visible only after this action */
  newlyVisible: string[];
  stateShot?: string;
  error?: string;
}
export interface ViewportCapture {
  viewport: string;
  width: number;
  status: number;
  finalUrl: string;
  blocks: RawBlock[];
  media: RawMedia[];
  links: RawLink[];
  forms: RawForm[];
  seo: SeoData;
  reveals: RevealRecord[];
  innerTextLength: number;
  documentHeight: number;
  errors: string[];
}

export type Surface = "desktop" | "mobile" | "both";
export interface ManifestBlock {
  id: string;
  sourceUrl: string;
  selector: string;
  role: string;
  text: string;
  renderedText?: string;
  textTransform?: string;
  media?: { src: string; alt: string | null; width?: number; height?: number; localPath?: string; kind: string; assetId?: string; candidates?: string[]; caption?: string };
  href?: string;
  newDestination?: string | null;
  surface: Surface;
  hiddenState?: string;
  context: string;
  tag: string;
  attr?: string;
  ariaLabel?: string;
  flags?: string[];
  /** document order within the page (desktop DOM order; phone-only blocks slotted after their neighbour) */
  order?: number;
}
export interface CloneRecord {
  id: string;
  canonicalId: string | null;
  sourceUrl: string;
  selector: string;
  reason: string;
  text: string;
  visibleOn: string[];
}
