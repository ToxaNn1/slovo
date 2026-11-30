CREATE TABLE "agent_requests" (
	"name" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "agent_requests_name_day_pk" PRIMARY KEY("name","day")
);
--> statement-breakpoint
ALTER TABLE "agent_requests" ADD CONSTRAINT "agent_requests_name_agent_tokens_name_fk" FOREIGN KEY ("name") REFERENCES "public"."agent_tokens"("name") ON DELETE cascade ON UPDATE no action;