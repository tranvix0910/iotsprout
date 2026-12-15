ALTER TABLE "progress" ADD COLUMN "steps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "progress" ADD COLUMN "current_step" integer DEFAULT 1 NOT NULL;