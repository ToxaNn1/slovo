ALTER TABLE "studio_model_calls" DROP CONSTRAINT "studio_model_calls_kind";--> statement-breakpoint
ALTER TABLE "studio_freestyles" ADD COLUMN "caption" text;--> statement-breakpoint
ALTER TABLE "studio_model_calls" ADD CONSTRAINT "studio_model_calls_kind" CHECK ("studio_model_calls"."kind" in ('generation', 'rewrite', 'freestyle', 'post-pick', 'caption'));