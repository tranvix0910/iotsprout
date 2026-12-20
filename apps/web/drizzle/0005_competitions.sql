CREATE TABLE "competition_runs" (
	"user_id" text NOT NULL,
	"competition" text NOT NULL,
	"time_ms" integer NOT NULL,
	"code" text NOT NULL,
	"code_hash" text NOT NULL,
	"submitted_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "competition_runs_user_id_competition_pk" PRIMARY KEY("user_id","competition")
);
--> statement-breakpoint
ALTER TABLE "competition_runs" ADD CONSTRAINT "competition_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "competition_runs_rank_idx" ON "competition_runs" USING btree ("competition","time_ms","submitted_at");