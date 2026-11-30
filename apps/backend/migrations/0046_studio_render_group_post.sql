ALTER TABLE "studio_renders" ADD COLUMN "group_post" text;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD CONSTRAINT "studio_renders_group_post" CHECK ("studio_renders"."group_post" is null or "studio_renders"."group_post" in ('pending', 'sent', 'failed', 'off'));--> statement-breakpoint
-- Renders done before the post was recorded show no post state: off.
UPDATE "studio_renders" SET "group_post" = 'off' WHERE "status" = 'done';