import { NextResponse } from "next/server";
import { backendFetchJson, setBackendAuthCookies } from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/lists/:id/collaborators/candidates?q= → seguidores a los que invitar
export async function GET(request, { params }) {
  const { id } = await params;
  const query = encodeURIComponent(request.nextUrl.searchParams.get("q") || "");
  const backend = await backendFetchJson(
    request,
    `/v1/lists/${encodeURIComponent(id)}/collaborators/candidates?q=${query}`,
  );
  const res = NextResponse.json(backend.json || {}, {
    status: backend.status || (backend.ok ? 200 : 500),
  });
  setBackendAuthCookies(res, backend, { secure: request.nextUrl.protocol === "https:" });
  return res;
}
