ALTER TABLE "studio_freestyles" ADD COLUMN "generation_id" uuid;--> statement-breakpoint
ALTER TABLE "studio_freestyles" ADD COLUMN "scenario" integer;--> statement-breakpoint
ALTER TABLE "studio_freestyles" ADD CONSTRAINT "studio_freestyles_generation_id_studio_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."studio_generations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_freestyles_generation_id_idx" ON "studio_freestyles" USING btree ("generation_id");--> statement-breakpoint
ALTER TABLE "studio_freestyles" ADD CONSTRAINT "studio_freestyles_scenario" CHECK (("studio_freestyles"."generation_id" is null) = ("studio_freestyles"."scenario" is null));