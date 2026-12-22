CREATE TABLE "post_revision_media" (
	"revision_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	CONSTRAINT "post_revision_media_revision_id_media_id_pk" PRIMARY KEY("revision_id","media_id")
);
--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "filename" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "upload_id" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "post_revision_media" ADD CONSTRAINT "post_revision_media_revision_id_post_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."post_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_revision_media" ADD CONSTRAINT "post_revision_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_revision_media_media_idx" ON "post_revision_media" USING btree ("media_id");--> statement-breakpoint
-- Backfill: structural (jsonb path) extraction of every media id each existing revision references.
INSERT INTO "post_revision_media" ("revision_id", "media_id")
SELECT DISTINCT r.id, m.id
FROM "post_revisions" r
CROSS JOIN LATERAL (
  SELECT v #>> '{}' AS mid FROM jsonb_path_query(r.doc, 'lax $.**.attrs.mediaId') v
  UNION SELECT v #>> '{}' FROM jsonb_path_query(r.doc, 'lax $.**.attrs.posterId') v
  UNION SELECT v #>> '{}' FROM jsonb_path_query(r.doc, 'lax $.**.attrs.tracks[*].mediaId') v
  UNION SELECT r.meta ->> 'coverMediaId'
  UNION SELECT r.meta ->> 'ogImageMediaId'
) refs
JOIN "media" m ON m.id::text = refs.mid
ON CONFLICT DO NOTHING;
