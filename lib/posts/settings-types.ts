import { z } from "zod";

/** Per-post settings edited in the side panel. The client always holds a full object; the API accepts any subset. */
export interface PostSettings {
  /** "" = automatic (derived from the title). */
  slug: string;
  /** "" = derived from the first paragraph. */
  excerpt: string;
  authorName: string;
  categoryId: string | null;
  tags: string[];
  /** ISO timestamp or null (null → "now" when first published). */
  publishedAt: string | null;
  coverMediaId: string | null;
  coverAlt: string;
  seoTitle: string;
  seoDescription: string;
  canonical: string;
  ogImageMediaId: string | null;
}

export type SettingsErrors = Partial<Record<keyof PostSettings, string>>;

export const settingsPatchSchema = z
  .object({
    slug: z.string().max(300).nullable(),
    excerpt: z.string().max(5000),
    authorName: z.string().max(200),
    categoryId: z.string().uuid().nullable(),
    tags: z.array(z.string().max(100)).max(40),
    publishedAt: z.string().datetime({ offset: true }).nullable(),
    coverMediaId: z.string().uuid().nullable(),
    coverAlt: z.string().max(5000).nullable(),
    seoTitle: z.string().max(5000).nullable(),
    seoDescription: z.string().max(5000).nullable(),
    canonical: z.string().max(5000).nullable(),
    ogImageMediaId: z.string().uuid().nullable(),
  })
  .partial();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export interface TaxonomyDto {
  categories: Array<{ id: string; slug: string; name: string }>;
  tags: Array<{ slug: string; name: string }>;
  authors: Array<{ slug: string; name: string }>;
}

/** Everything the editor needs to (re)load a draft. */
export interface DraftDto {
  title: string;
  doc: unknown;
  draftRevision: number;
  settings: PostSettings;
  status: "draft" | "published" | "trashed";
  slug: string;
  hasUnpublishedChanges: boolean;
}
