CREATE TABLE "studio_freestyles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"request" jsonb NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"module" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"repaired" boolean DEFAULT false NOT NULL,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"verdict" text,
	"reason" text DEFAULT '' NOT NULL,
	"rated_at" timestamp with time zone,
	CONSTRAINT "studio_freestyles_status" CHECK ("studio_freestyles"."status" in ('generating', 'ready', 'failed')),
	CONSTRAINT "studio_freestyles_verdict" CHECK ("studio_freestyles"."verdict" is null or "studio_freestyles"."verdict" in ('good', 'bad'))
);
--> statement-breakpoint
ALTER TABLE "studio_model_calls" DROP CONSTRAINT "studio_model_calls_kind";--> statement-breakpoint
ALTER TABLE "studio_renders" DROP CONSTRAINT "studio_renders_kind";--> statement-breakpoint
ALTER TABLE "studio_model_calls" ADD COLUMN "freestyle_id" uuid;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD COLUMN "freestyle_id" uuid;--> statement-breakpoint
CREATE INDEX "studio_freestyles_created_at_idx" ON "studio_freestyles" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "studio_freestyles_rated_at_idx" ON "studio_freestyles" USING btree ("rated_at");--> statement-breakpoint
ALTER TABLE "studio_model_calls" ADD CONSTRAINT "studio_model_calls_freestyle_id_studio_freestyles_id_fk" FOREIGN KEY ("freestyle_id") REFERENCES "public"."studio_freestyles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD CONSTRAINT "studio_renders_freestyle_id_studio_freestyles_id_fk" FOREIGN KEY ("freestyle_id") REFERENCES "public"."studio_freestyles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_renders_freestyle_id_idx" ON "studio_renders" USING btree ("freestyle_id");--> statement-breakpoint
ALTER TABLE "studio_model_calls" ADD CONSTRAINT "studio_model_calls_kind" CHECK ("studio_model_calls"."kind" in ('generation', 'rewrite', 'freestyle'));--> statement-breakpoint
ALTER TABLE "studio_renders" ADD CONSTRAINT "studio_renders_kind" CHECK (("studio_renders"."generation_id" is not null and "studio_renders"."scenario" is not null and "studio_renders"."source_id" is null and "studio_renders"."overlay" is null and "studio_renders"."freestyle_id" is null) or ("studio_renders"."generation_id" is null and "studio_renders"."scenario" is null and "studio_renders"."source_id" is not null and "studio_renders"."overlay" is not null and "studio_renders"."freestyle_id" is null) or ("studio_renders"."generation_id" is null and "studio_renders"."scenario" is null and "studio_renders"."source_id" is null and "studio_renders"."overlay" is null and "studio_renders"."freestyle_id" is not null));