CREATE TABLE "studio_generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"request" jsonb NOT NULL,
	"word_id" text,
	"status" text NOT NULL,
	"error" text,
	"scenarios" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	CONSTRAINT "studio_generations_status" CHECK ("studio_generations"."status" in ('generating', 'ready', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "studio_music" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"seconds" double precision NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_ratings" (
	"generation_id" uuid NOT NULL,
	"scenario" integer NOT NULL,
	"verdict" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"rated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_ratings_generation_id_scenario_pk" PRIMARY KEY("generation_id","scenario"),
	CONSTRAINT "studio_ratings_verdict" CHECK ("studio_ratings"."verdict" in ('good', 'bad'))
);
--> statement-breakpoint
CREATE TABLE "studio_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"bytes" integer NOT NULL,
	"frames" integer DEFAULT 1 NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_references_kind" CHECK ("studio_references"."kind" in ('image', 'video'))
);
--> statement-breakpoint
CREATE TABLE "studio_renders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"generation_id" uuid NOT NULL,
	"scenario" integer NOT NULL,
	"size" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"renderer" text,
	"progress" double precision DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	"video_key" text,
	"video_bytes" integer,
	"video_seconds" double precision,
	"error" text,
	CONSTRAINT "studio_renders_size" CHECK ("studio_renders"."size" in ('9:16', '4:5', '1:1', '16:9')),
	CONSTRAINT "studio_renders_status" CHECK ("studio_renders"."status" in ('queued', 'rendering', 'done', 'failed')),
	CONSTRAINT "studio_renders_renderer" CHECK ("studio_renders"."renderer" is null or "studio_renders"."renderer" in ('server', 'browser'))
);
--> statement-breakpoint
CREATE TABLE "studio_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"password_hash" text,
	"server_render" boolean DEFAULT true NOT NULL,
	"render_failures_in_row" integer DEFAULT 0 NOT NULL,
	"daily_generations" integer DEFAULT 30 NOT NULL,
	"monthly_usd" double precision DEFAULT 30 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_sign_in_failures" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "studio_ratings" ADD CONSTRAINT "studio_ratings_generation_id_studio_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."studio_generations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD CONSTRAINT "studio_renders_generation_id_studio_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."studio_generations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_generations_created_at_idx" ON "studio_generations" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "studio_generations_word_id_idx" ON "studio_generations" USING btree ("word_id");--> statement-breakpoint
CREATE INDEX "studio_ratings_rated_at_idx" ON "studio_ratings" USING btree ("rated_at");--> statement-breakpoint
CREATE INDEX "studio_references_created_at_idx" ON "studio_references" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "studio_renders_generation_id_idx" ON "studio_renders" USING btree ("generation_id");--> statement-breakpoint
CREATE INDEX "studio_renders_status_created_at_idx" ON "studio_renders" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_sessions_token_hash_idx" ON "studio_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "studio_sessions_expires_at_idx" ON "studio_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "studio_sign_in_failures_ip_at_idx" ON "studio_sign_in_failures" USING btree ("ip","at");