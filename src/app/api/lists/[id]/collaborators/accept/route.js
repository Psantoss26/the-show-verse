import { NextResponse } from "next/server";
import { backendFetchJson, setBackendAuthCookies } from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/lists/:id/collaborators/accept → aceptar la invitación propia
export async function POST(request, { params }) {
  const { id } = await params;
  const backend = await backendFetchJson(
    request,
    `/v1/lists/${encodeURIComponent(id)}/collaborators/accept`,
    { method: "POST" },
  );
  const res = NextResponse.json(backend.json || {}, {
    status: backend.status || (backend.ok ? 200 : 500),
  });
  setBackendAuthCookies(res, backend, { secure: request.nextUrl.protocol === "https:" });
  return res;
}
