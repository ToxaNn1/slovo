CREATE TABLE "search_not_found_counters" (
	"edition_id" text NOT NULL,
	"day" date NOT NULL,
	"word" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "search_not_found_counters_edition_id_day_word_pk" PRIMARY KEY("edition_id","day","word")
);
--> statement-breakpoint
ALTER TABLE "sign_in_counts" DROP CONSTRAINT "sign_in_counts_counted";--> statement-breakpoint
ALTER TABLE "sign_in_counts" ADD CONSTRAINT "sign_in_counts_counted" CHECK ("counted" in ('code-sent', 'codeRequestsPerIp', 'codesPerEmail', 'codesPerEmailPerDay', 'codeChecksPerIp', 'codeChecksPerEmailPerDay', 'googleSignInsPerIp', 'appleSignInsPerIp', 'searchNotFoundPerIp'));