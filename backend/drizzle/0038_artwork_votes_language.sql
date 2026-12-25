ALTER TABLE "artwork_votes" ADD COLUMN "language" text DEFAULT 'any' NOT NULL;
--> statement-breakpoint
-- Las portadas y los logos ya elegidos cuentan como español; el resto de
-- imágenes (fondo de la ficha, portada móvil…) es común a todos los idiomas.
UPDATE "artwork_votes" SET "language" = 'es'
WHERE ("media_type" IN ('movie', 'tv') AND "kind" IN ('poster', 'cardBackdrop', 'logo'))
   OR ("media_type" = 'season' AND "kind" = 'poster')
   OR ("media_type" = 'collection' AND "kind" IN ('poster', 'background'));
--> statement-breakpoint
ALTER TABLE "artwork_votes" DROP CONSTRAINT "artwork_votes_user_id_media_type_tmdb_id_kind_pk";
--> statement-breakpoint
ALTER TABLE "artwork_votes" ADD CONSTRAINT "artwork_votes_user_id_media_type_tmdb_id_kind_language_pk" PRIMARY KEY("user_id","media_type","tmdb_id","kind","language");
