CREATE TABLE "studio_model_calls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"generation_id" uuid,
	"kind" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"cost_usd" double precision NOT NULL,
	CONSTRAINT "studio_model_calls_kind" CHECK ("studio_model_calls"."kind" in ('generation', 'rewrite'))
);
--> statement-breakpoint
CREATE TABLE "studio_owner_alerts" (
	"key" text PRIMARY KEY NOT NULL,
	"sent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "studio_model_calls" ADD CONSTRAINT "studio_model_calls_generation_id_studio_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."studio_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_model_calls_at_idx" ON "studio_model_calls" USING btree ("at");