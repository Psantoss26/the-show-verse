// src/app/api/community/[type]/[tmdbId]/artwork/votes/route.js
// Cuántas veces está elegida cada imagen de un título, por tipo
// ({ votes: { poster: { '/x.jpg': 3 } } }): el contador de las tarjetas de
// «Portadas y fondos». Ver backend/src/lib/artworkVotes.js.
import { NextResponse } from "next/server";
import { clientIpHeaders } from "@/lib/backend/server";
import { withArtworkLanguage } from "@/lib/language/artworkLanguage";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const BASE = process.env.BACKEND_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL;

export async function GET(request, { params }) {
  const p = await params;
  const art = new URL(request.url).searchParams.get("art");
  const res = await fetch(withArtworkLanguage(`${BASE}/v1/community/${p.type}/${p.tmdbId}/artwork/votes`, art), { cache: "no-store", headers: clientIpHeaders(request) });
  const json = await res.json().catch(() => ({ votes: {} }));
  return NextResponse.json(json, { status: res.ok ? 200 : res.status });
}
