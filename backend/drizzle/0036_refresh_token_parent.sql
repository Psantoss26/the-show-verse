-- Rotación de refresh tokens con confirmación: el token nuevo apunta al que
-- se usó para pedirlo, y éste no se retira hasta que el dispositivo usa el
-- nuevo (una respuesta de refresco perdida ya no cierra la sesión).
ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "parent_id" uuid
  REFERENCES "refresh_tokens"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_refresh_tokens_parent_id" ON "refresh_tokens" ("parent_id");
