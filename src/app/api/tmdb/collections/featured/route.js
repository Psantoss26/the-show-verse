import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import {
  COLLECTION_PREVIEW_ARTWORK_COUNT,
  FEATURED_COLLECTION_IDS,
  toCollectionPreviewItems,
  toCollectionSummary,
  withCollectionPreviewArtwork,
} from "@/lib/tmdb/featuredCollections";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";
import { resolveArtworkPicks } from "@/lib/tmdb/artworkPicks.server";

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
const TMDB_API = "https://api.themoviedb.org/3";

function buildTmdbUrl(path, language) {
  const url = new URL(`${TMDB_API}${path}`);
  url.searchParams.set("api_key", TMDB_KEY || "");
  url.searchParams.set("language", language);
  return url.toString();
}

// Con más de cien destacadas, pedirlas todas a la vez rozaba el límite de
// TMDb: como mucho estas a la vez.
const MAX_CONCURRENT = 12;
let active = 0;
const waiting = [];
async function limited(task) {
  if (active >= MAX_CONCURRENT) await new Promise((resolve) => waiting.push(resolve));
  active += 1;
  try {
    return await task();
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

const DAY = 86_400;

// Lo que una respuesta espera al arte de las vistas previas en frío (tras un
// despliegue). Lo que no llegue lo resuelve el cliente por lote, como antes; el
// arte sigue calentándose en segundo plano y sale en las respuestas siguientes.
const PREVIEW_ARTWORK_BUDGET_MS = 1500;

// Elecciones de UNA colección, guardadas un día: la regeneración horaria del
// catálogo lee unas pocas rutas por colección, no la ficha entera de cada
// película. Si falla alguna no se guarda (un fallo de TMDb es transitorio).
// La elección es la de /api/tmdb/artwork: lo elegido aquí es lo que el cliente
// habría elegido. `art` es el idioma de portadas («» = sin elegir).
const readCollectionPreviewPicks = unstable_cache(
  async (_collectionId, idsKey, art) => {
    const ids = idsKey.split(",").filter(Boolean);
    const entries = await Promise.all(
      ids.map(async (id) => {
        const picks = await resolveArtworkPicks(`movie:${id}`, { art: art || null });
        if (!picks) throw new Error(`Sin arte para la película ${id}`);
        return [`movie:${id}`, picks];
      }),
    );
    return Object.fromEntries(entries);
  },
  ["featured-collection-preview-picks-v2"],
  { revalidate: DAY },
);

// Elecciones ya leídas, en memoria del proceso: cada respuesta del catálogo
// las añade sin volver a la caché de datos (son cientos de colecciones).
const PICKS_MEMO_TTL_MS = 6 * 60 * 60 * 1000;
const picksMemo = new Map(); // `${collectionId}:${idsKey}:${art}` -> { picks, expiresAt }

async function collectionPreviewPicks(collection, deadline, art) {
  const items = Array.isArray(collection?.previewItems) ? collection.previewItems : [];
  const idsKey = items
    .slice(0, COLLECTION_PREVIEW_ARTWORK_COUNT)
    .map((item) => item.id)
    .join(",");
  if (!idsKey) return null;
  const memoKey = `${collection.id}:${idsKey}:${art}`;
  const memo = picksMemo.get(memoKey);
  if (memo && memo.expiresAt > Date.now()) return memo.picks;

  const request = readCollectionPreviewPicks(String(collection.id), idsKey, art).then(
    (picks) => {
      picksMemo.set(memoKey, { picks, expiresAt: Date.now() + PICKS_MEMO_TTL_MS });
      return picks;
    },
    () => null,
  );
  let timer = 0;
  const picks = await Promise.race([
    request,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), Math.max(0, deadline - Date.now()));
    }),
  ]);
  clearTimeout(timer);
  return picks;
}

async function withPreviewArtwork(collections, art) {
  const deadline = Date.now() + PREVIEW_ARTWORK_BUDGET_MS;
  return Promise.all(
    collections.map(async (collection) => ({
      ...collection,
      previewItems: withCollectionPreviewArtwork(
        collection.previewItems || [],
        await collectionPreviewPicks(collection, deadline, art),
      ),
    })),
  );
}

async function fetchJson(url, init) {
  const res = await fetch(url, init);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(j?.status_message || "TMDb request failed"), { status: res.status });
  }
  return j;
}

const readFeaturedCollections = unstable_cache(async (language) => {
    // Primero, eliminar IDs duplicados del array original
    const uniqueIds = [...new Set(FEATURED_COLLECTION_IDS)];
    // TMDb borra colecciones de vez en cuando: un 404 es definitivo y no deja el
    // catálogo incompleto. Contarlo como fallo impedía guardarlo, y cada visita
    // volvía a montar las más de doscientas.
    let failed = 0;

    const collections = await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          const tmdbUrl = buildTmdbUrl(`/collection/${id}`, language);
          const c = await limited(() => fetchJson(tmdbUrl, {
            cache: "force-cache",
            next: { revalidate: 3600 }, // 1 hora
            signal: AbortSignal.timeout(8000),
          }));
          return { summary: toCollectionSummary(c), raw: c };
        } catch (err) {
          if (err?.status !== 404) failed += 1;
          console.warn(`❌ Error colección ${id}:`, err.message);
          return null;
        }
      }),
    );

    // Las películas de cada colección viajan con el catálogo: el índice pinta
    // sus filas sin pedir cada colección aparte. El arte de las primeras se
    // añade en cada respuesta (ver `withPreviewArtwork`).
    const validCollections = collections
      .filter(Boolean)
      .map(({ summary, raw }) => ({
        ...summary,
        previewItems: toCollectionPreviewItems(raw),
      }));

    // Deduplicar primero por ID
    const uniqueById = Array.from(
      new Map(validCollections.map((c) => [c.id, c])).values(),
    );

    // Don't persist an incomplete catalog when an upstream request fails.
    if (failed > 0 || uniqueById.length === 0) {
      throw Object.assign(new Error("Incomplete collections catalog"), { collections: uniqueById });
    }
    return uniqueById;
}, ["featured-collections-summary-v2"], { revalidate: 3600 });

const pendingCollections = new Map(); // idioma de TMDb -> Promise
function loadFeaturedCollections(language) {
  if (!pendingCollections.has(language)) {
    pendingCollections.set(
      language,
      readFeaturedCollections(language).finally(() => pendingCollections.delete(language)),
    );
  }
  return pendingCollections.get(language);
}

export async function GET(request) {
  // En la URL y no en la cookie: la respuesta es pública y se cachea por URL.
  const { searchParams } = new URL(request.url);
  const language = resolveContentLanguage({
    lang: searchParams.get("lang"),
    art: searchParams.get("art"),
  });
  const art = language.art || "";
  try {
    if (!TMDB_KEY)
      return NextResponse.json({ error: "Missing TMDb key" }, { status: 500 });
    const collections = await withPreviewArtwork(await loadFeaturedCollections(language.tmdb), art);
    // En frío falta arte: que el navegador no guarde esta respuesta diez
    // minutos, para recibir el completo en cuanto esté.
    const complete = collections.every((c) =>
      (c.previewItems || [])
        .slice(0, COLLECTION_PREVIEW_ARTWORK_COUNT)
        .every((item) => item._listPreviewPoster !== undefined),
    );

    // No deduplicar por nombre, ya que diferentes versiones pueden tener nombres similares
    return NextResponse.json(
      { ok: true, collections },
      {
        headers: {
          "Cache-Control": complete
            ? "public, max-age=600, s-maxage=3600, stale-while-revalidate=7200"
            : "no-store",
        },
      },
    );
  } catch (e) {
    if (Array.isArray(e?.collections) && e.collections.length > 0) {
      return NextResponse.json(
        { ok: true, collections: await withPreviewArtwork(e.collections, art) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: e?.message || "Server error" },
      { status: 500 },
    );
  }
}
