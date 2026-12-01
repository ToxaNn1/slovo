CREATE TABLE "content_drafts" (
	"batch_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"id" text NOT NULL,
	"position" integer NOT NULL,
	"op" text NOT NULL,
	"fields" jsonb NOT NULL,
	"base_version" integer,
	"outcome" text,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "content_drafts_batch_id_kind_id_pk" PRIMARY KEY("batch_id","kind","id")
);
--> statement-breakpoint
ALTER TABLE "content_batches" ADD COLUMN "held" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "content_batches" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "content_drafts" ADD CONSTRAINT "content_drafts_batch_id_content_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."content_batches"("id") ON DELETE no action ON UPDATE no action;