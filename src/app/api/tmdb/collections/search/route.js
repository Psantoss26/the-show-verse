import { NextResponse } from "next/server";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";
import { toCollectionSummary } from "@/lib/tmdb/featuredCollections";

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
const TMDB_API = "https://api.themoviedb.org/3";

function buildTmdbUrl(path, params = {}) {
  const url = new URL(`${TMDB_API}${path}`);
  url.searchParams.set("api_key", TMDB_KEY || "");
  Object.entries(params).forEach(
    ([k, v]) => v != null && url.searchParams.set(k, String(v)),
  );
  return url.toString();
}

async function fetchJson(url, init) {
  const res = await fetch(url, init);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.status_message || "TMDb request failed");
  return j;
}

export async function GET(request) {
  try {
    if (!TMDB_KEY)
      return NextResponse.json({ error: "Missing TMDb key" }, { status: 500 });

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("query") || "";

    if (!query.trim()) {
      return NextResponse.json({ ok: true, collections: [] });
    }

    // En la URL y no en la cookie: la respuesta es pública y se cachea por URL.
    const { tmdb: language } = resolveContentLanguage({ lang: searchParams.get("lang") });

    // Buscar colecciones que coincidan
    const searchUrl = await buildTmdbUrl("/search/collection", { language, query, page: 1 });
    const searchRes = await fetchJson(
      searchUrl,
      { cache: "force-cache", next: { revalidate: 3600 } },
    );

    const results = Array.isArray(searchRes?.results) ? searchRes.results : [];

    // Obtener detalles de cada colección (necesitamos item_count)
    const collections = await Promise.all(
      results.slice(0, 20).map(async (item) => {
        try {
          const detailUrl = await buildTmdbUrl(`/collection/${item.id}`, { language });
          const c = await fetchJson(detailUrl, {
            cache: "force-cache",
            next: { revalidate: 3600 },
          });
          // Mismo formato que las destacadas (incluida la popularidad).
          return toCollectionSummary(c);
        } catch {
          return null;
        }
      }),
    );

    const validCollections = collections.filter(Boolean);
    const uniqueCollections = Array.from(
      new Map(validCollections.map((c) => [c.id, c])).values(),
    );

    return NextResponse.json(
      { ok: true, collections: uniqueCollections },
      {
        headers: {
          "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
        },
      },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "Server error" },
      { status: 500 },
    );
  }
}
