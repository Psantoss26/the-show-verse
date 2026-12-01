-- Un título nunca está a la vez en favoritos y en pendientes: al entrar en
-- favoritos (a mano, importación, Letterboxd, bots… de la forma que sea) sale
-- de pendientes. Se limpia lo que ya estuviera en las dos.
DELETE FROM "watchlist" w
USING "favorites" f
WHERE w."user_id" = f."user_id"
  AND w."tmdb_id" = f."tmdb_id"
  AND w."media_type" = f."media_type";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "favorites_leave_watchlist"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "watchlist"
  WHERE "user_id" = NEW."user_id"
    AND "tmdb_id" = NEW."tmdb_id"
    AND "media_type" = NEW."media_type";
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- UPDATE OF added_at: volver a añadir un favorito existente (upsert de la
-- ruta) también cuenta; refrescar su póster o título, no.
CREATE TRIGGER "favorites_leave_watchlist"
AFTER INSERT OR UPDATE OF "added_at" ON "favorites"
FOR EACH ROW EXECUTE FUNCTION "favorites_leave_watchlist"();
