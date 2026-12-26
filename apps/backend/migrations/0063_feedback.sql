CREATE TABLE "feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition_id" text NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"reply_email" text,
	"app_version" text NOT NULL,
	"device_model" text NOT NULL,
	"support_code" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"read_at" timestamp with time zone,
	"account_id" uuid
);
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_edition_id_received_at_index" ON "feedback" USING btree ("edition_id","received_at");--> statement-breakpoint
CREATE INDEX "feedback_received_at_index" ON "feedback" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "feedback_account_id_index" ON "feedback" USING btree ("account_id");