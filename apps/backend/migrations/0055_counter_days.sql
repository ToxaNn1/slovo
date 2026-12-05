CREATE TABLE "community_counter_days" (
	"edition_id" text NOT NULL,
	"day" date NOT NULL,
	"entry_id" text NOT NULL,
	"known" integer DEFAULT 0 NOT NULL,
	"unknown" integer DEFAULT 0 NOT NULL,
	"saved" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "community_counter_days_edition_id_day_entry_id_pk" PRIMARY KEY("edition_id","day","entry_id")
);
--> statement-breakpoint
CREATE TABLE "questionnaire_answer_days" (
	"edition_id" text NOT NULL,
	"day" date NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "questionnaire_answer_days_edition_id_day_question_answer_pk" PRIMARY KEY("edition_id","day","question","answer")
);
