import { sql } from "drizzle-orm";
import {
  boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, bigint, doublePrecision,
} from "drizzle-orm/pg-core";

/* ---------- Better Auth ---------- */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("admin"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Taxonomy / authors ---------- */
export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Public byline identities (live had /author/elivatr/ and /author/thegauravpy/). Not login users. */
export const authors = pgTable("authors", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Media ---------- */
export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  kind: text("kind", { enum: ["image", "video", "track", "poster"] }).notNull(),
  mime: text("mime").notNull(),
  bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
  width: integer("width"),
  height: integer("height"),
  duration: doublePrecision("duration"),
  status: text("status", { enum: ["pending", "processing", "ready", "failed"] }).notNull().default("pending"),
  ownerPostId: uuid("owner_post_id"),
  /** Idempotency key for imported assets (e.g. original asset id / source URL). */
  sourceRef: text("source_ref").unique(),
  variants: jsonb("variants").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdBy: text("created_by"),
  /** Original (sanitised) file name, for display. */
  filename: text("filename"),
  /** Multipart upload id while a large upload is in flight. Not a URL; safe to persist. */
  uploadId: text("upload_id"),
  /** Machine-readable failure code when status = 'failed'. */
  error: text("error"),
  /** When the current finalisation claim started; a claim older than 3 minutes is considered abandoned and may be reclaimed. */
  processingAt: timestamp("processing_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Posts ---------- */
export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    status: text("status", { enum: ["draft", "published", "trashed"] }).notNull().default("draft"),
    title: text("title").notNull().default(""),
    /** Current working draft (editor JSON doc, see lib/editor/schema.ts). Never served publicly. */
    draftDoc: jsonb("draft_doc").$type<unknown>(),
    docVersion: integer("doc_version").notNull().default(1),
    draftUpdatedAt: timestamp("draft_updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Optimistic concurrency counter for autosave. */
    draftRevision: integer("draft_revision").notNull().default(0),
    publishedRevisionId: uuid("published_revision_id"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    authorId: uuid("author_id").references(() => authors.id),
    categoryId: uuid("category_id").references(() => categories.id),
    excerpt: text("excerpt").notNull().default(""),
    coverMediaId: uuid("cover_media_id").references(() => media.id),
    coverAlt: text("cover_alt"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    canonical: text("canonical"),
    ogImageMediaId: uuid("og_image_media_id").references(() => media.id),
    legacyPath: text("legacy_path"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    trashedAt: timestamp("trashed_at", { withTimezone: true }),
    /** Slug the author wants once the (already published) post is next updated; `slug` stays the live URL until then. */
    draftSlug: text("draft_slug").unique(),
    /** Publish date chosen in the editor; copied to publishedAt when the post is published/updated. */
    draftPublishedAt: timestamp("draft_published_at", { withTimezone: true }),
    /** draftRevision at the moment the live revision was published (null = never published or imported). */
    publishedDraftRevision: integer("published_draft_revision"),
  },
  (t) => [index("posts_status_published_idx").on(t.status, t.publishedAt)],
);

export const postTags = pgTable(
  "post_tags",
  {
    postId: uuid("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] })],
);

/** Immutable snapshots. The public site renders ONLY the revision referenced by posts.published_revision_id. */
export interface RevisionMeta {
  title: string;
  slug: string;
  excerpt: string;
  coverMediaId: string | null;
  coverAlt: string | null;
  ogImageMediaId: string | null;
  author: { slug: string; name: string } | null;
  category: { slug: string; name: string } | null;
  tags: Array<{ slug: string; name: string }>;
  seoTitle: string | null;
  seoDescription: string | null;
  canonical: string | null;
  publishedAt: string | null;
  modifiedAt: string | null;
}

export const postRevisions = pgTable(
  "post_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    doc: jsonb("doc").$type<unknown>().notNull(),
    docVersion: integer("doc_version").notNull().default(1),
    meta: jsonb("meta").$type<RevisionMeta>().notNull(),
    kind: text("kind", { enum: ["autosave", "manual", "publish"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (t) => [index("post_revisions_post_idx").on(t.postId, t.createdAt), uniqueIndex("post_revisions_id_post_idx").on(t.id, t.postId)],
);

/** Exact media references of each revision (maintained at publish time; backfilled by migration 0002). */
export const postRevisionMedia = pgTable(
  "post_revision_media",
  {
    revisionId: uuid("revision_id").notNull().references(() => postRevisions.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id").notNull().references(() => media.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.revisionId, t.mediaId] }), index("post_revision_media_media_idx").on(t.mediaId)],
);

/** Permanent redirects created when the slug of a published post changes (consulted by the [slug] route → 308). */
export const redirects = pgTable("redirects", {
  fromSlug: text("from_slug").primaryKey(),
  toSlug: text("to_slug").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Post = typeof posts.$inferSelect;
export type Media = typeof media.$inferSelect;

/* ---------- Shared abuse-control state (serverless: memory is per instance, so these live in Postgres) ---------- */
/** Better Auth's database rate-limit store (`rateLimit.storage: "database"`); column set is dictated by Better Auth. */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** Fixed-window counters for the public forms (lib/forms/shared-store.ts). Rows are pruned once expired. */
export const formRateLimits = pgTable("form_rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
});

/** Single-use form token nonces (replay protection). Rows are pruned once expired. */
export const formNonces = pgTable("form_nonces", {
  nonce: text("nonce").primaryKey(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
});
