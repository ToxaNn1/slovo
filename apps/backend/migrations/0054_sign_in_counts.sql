CREATE TABLE "sign_in_counts" (
	"day" date NOT NULL,
	"counted" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "sign_in_counts_day_counted_pk" PRIMARY KEY("day","counted"),
	CONSTRAINT "sign_in_counts_counted" CHECK ("counted" in ('code-sent', 'codeRequestsPerIp', 'codesPerEmail', 'codesPerEmailPerDay', 'codeChecksPerIp', 'codeChecksPerEmailPerDay', 'googleSignInsPerIp', 'appleSignInsPerIp'))
);
