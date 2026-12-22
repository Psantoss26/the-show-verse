import { NextResponse } from "next/server";
import { backendFetchJson, setBackendAuthCookies } from "@/lib/backend/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// DELETE /api/lists/:id/collaborators/:userId → retirar, rechazar o salir
export async function DELETE(request, { params }) {
  const { id, userId } = await params;
  const backend = await backendFetchJson(
    request,
    `/v1/lists/${encodeURIComponent(id)}/collaborators/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
  const res = NextResponse.json(backend.json || {}, {
    status: backend.status || (backend.ok ? 200 : 500),
  });
  setBackendAuthCookies(res, backend, { secure: request.nextUrl.protocol === "https:" });
  return res;
}
