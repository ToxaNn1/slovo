CREATE TABLE "studio_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"carousel" jsonb NOT NULL,
	"group_post" text NOT NULL,
	CONSTRAINT "studio_posts_group_post" CHECK ("studio_posts"."group_post" in ('sent', 'failed', 'off'))
);
--> statement-breakpoint
ALTER TABLE "studio_model_calls" DROP CONSTRAINT "studio_model_calls_kind";--> statement-breakpoint
CREATE INDEX "studio_posts_created_at_idx" ON "studio_posts" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "studio_model_calls" ADD CONSTRAINT "studio_model_calls_kind" CHECK ("studio_model_calls"."kind" in ('generation', 'rewrite', 'freestyle', 'post-pick'));