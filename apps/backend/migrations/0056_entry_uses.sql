ALTER TABLE "community_counter_days" ADD COLUMN "seen" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counter_days" ADD COLUMN "listened" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counter_days" ADD COLUMN "shared" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counter_days" ADD COLUMN "game_right" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counter_days" ADD COLUMN "game_wrong" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counters" ADD COLUMN "seen" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counters" ADD COLUMN "listened" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counters" ADD COLUMN "shared" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counters" ADD COLUMN "game_right" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "community_counters" ADD COLUMN "game_wrong" integer DEFAULT 0 NOT NULL;