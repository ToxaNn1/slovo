CREATE TABLE "studio_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"seconds" double precision NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_sources_mime" CHECK ("studio_sources"."mime" in ('video/mp4', 'video/quicktime'))
);
--> statement-breakpoint
ALTER TABLE "studio_renders" ALTER COLUMN "generation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_renders" ALTER COLUMN "scenario" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD COLUMN "source_id" uuid;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD COLUMN "overlay" jsonb;--> statement-breakpoint
ALTER TABLE "studio_renders" ADD CONSTRAINT "studio_renders_source_id_studio_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."studio_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_renders_source_id_idx" ON "studio_renders" USING btree ("source_id");--> statement-breakpoint
ALTER TABLE "studio_renders" ADD CONSTRAINT "studio_renders_kind" CHECK (("studio_renders"."generation_id" is not null and "studio_renders"."scenario" is not null and "studio_renders"."source_id" is null and "studio_renders"."overlay" is null) or ("studio_renders"."generation_id" is null and "studio_renders"."scenario" is null and "studio_renders"."source_id" is not null and "studio_renders"."overlay" is not null));