CREATE TABLE "sign_in_code_editions" (
	"identifier" text PRIMARY KEY NOT NULL,
	"edition_id" text NOT NULL
);
--> statement-breakpoint
INSERT INTO "sign_in_code_editions" ("identifier", "edition_id")
SELECT DISTINCT ON ("identifier") "identifier", "edition_id" FROM "sign_in_codes"
WHERE "edition_id" IS NOT NULL ORDER BY "identifier", "created_at" DESC;
--> statement-breakpoint
ALTER TABLE "sign_in_codes" DROP COLUMN "edition_id";
