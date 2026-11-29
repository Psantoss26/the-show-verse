CREATE TABLE "letterboxd_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"tmdb_id" integer NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "chk_letterboxd_outbox_action" CHECK (action IN ('watch', 'rate', 'like', 'watchlist', 'review')),
	CONSTRAINT "chk_letterboxd_outbox_status" CHECK (status IN ('pending', 'sent', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "letterboxd_outbox" ADD CONSTRAINT "letterboxd_outbox_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_letterboxd_outbox_user_status" ON "letterboxd_outbox" USING btree ("user_id","status","created_at");