CREATE TABLE "redirects" (
	"from_slug" text PRIMARY KEY NOT NULL,
	"to_slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "processing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "draft_slug" text;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "draft_published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "published_draft_revision" integer;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_draft_slug_unique" UNIQUE("draft_slug");