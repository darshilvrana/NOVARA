ALTER TABLE "collections" ADD COLUMN "cover_gradient" jsonb DEFAULT '["#7c3aed","#22d3ee"]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "is_editorial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "popularity_rank" integer;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "editorial_meta" jsonb;