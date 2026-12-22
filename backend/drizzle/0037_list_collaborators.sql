CREATE TABLE "user_list_collaborators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "chk_list_collaborators_status" CHECK (status IN ('pending', 'accepted'))
);
--> statement-breakpoint
ALTER TABLE "user_list_items" ADD COLUMN "added_by" uuid;
--> statement-breakpoint
ALTER TABLE "user_lists" ADD COLUMN "is_collaborative" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "user_list_collaborators" ADD CONSTRAINT "user_list_collaborators_list_id_user_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."user_lists"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_list_collaborators" ADD CONSTRAINT "user_list_collaborators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "idx_list_collaborators_pair" ON "user_list_collaborators" USING btree ("list_id","user_id");
--> statement-breakpoint
CREATE INDEX "idx_list_collaborators_user" ON "user_list_collaborators" USING btree ("user_id","status");
--> statement-breakpoint
ALTER TABLE "user_list_items" ADD CONSTRAINT "user_list_items_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "idx_list_items_added_by" ON "user_list_items" USING btree ("added_by");
--> statement-breakpoint
-- Lo que ya había lo añadió el dueño de la lista.
UPDATE "user_list_items" SET "added_by" = l."user_id" FROM "user_lists" l WHERE l."id" = "user_list_items"."list_id";
