ALTER TABLE "user_preferences" ALTER COLUMN "language" SET DEFAULT 'en-US';
--> statement-breakpoint
-- Las cuentas que ya existían sin idioma guardado siguen en español; el inglés
-- es solo para las nuevas.
UPDATE "user_preferences" SET "language" = 'es-ES' WHERE "language" IS NULL;
--> statement-breakpoint
INSERT INTO "user_preferences" ("user_id", "language")
SELECT "id", 'es-ES' FROM "users"
ON CONFLICT ("user_id") DO NOTHING;
