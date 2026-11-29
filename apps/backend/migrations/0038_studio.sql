CREATE TABLE "studio_generations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"ok" boolean NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "studio_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" text NOT NULL,
	"brief" jsonb NOT NULL,
	"status" text NOT NULL,
	"generating_since" timestamp with time zone,
	"error" text,
	"variants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"choice" integer,
	"pending_edit" jsonb,
	"video" jsonb,
	"verdict" text,
	"reason" text DEFAULT '' NOT NULL,
	"verdict_at" timestamp with time zone,
	"shared_at" timestamp with time zone,
	CONSTRAINT "studio_requests_status" CHECK ("studio_requests"."status" in ('submitted', 'generating', 'ready', 'failed')),
	CONSTRAINT "studio_requests_verdict" CHECK ("studio_requests"."verdict" is null or "studio_requests"."verdict" in ('good', 'bad'))
);
--> statement-breakpoint
CREATE TABLE "studio_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"owner_only" boolean DEFAULT true NOT NULL,
	"edits_without_approval" boolean DEFAULT false NOT NULL,
	"daily_cap" integer DEFAULT 30 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_sign_in_failures" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "studio_generations" ADD CONSTRAINT "studio_generations_request_id_studio_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."studio_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_generations_at_idx" ON "studio_generations" USING btree ("at");--> statement-breakpoint
CREATE INDEX "studio_requests_created_at_idx" ON "studio_requests" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "studio_sign_in_failures_ip_at_idx" ON "studio_sign_in_failures" USING btree ("ip","at");