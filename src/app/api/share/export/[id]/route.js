import { findImageDownload, imageDownloadName } from "@/lib/share/imageDownloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Descarga de una imagen de compartir ya generada (ver lib/share/imageDownloads).
// La pide el gestor de descargas de Android. Va bajo `export` porque el service
// worker deja esas rutas fuera de su caché.
export async function GET(request, { params }) {
  const { id } = await params;
  const image = findImageDownload(id);
  if (!image) return new Response("Not found", { status: 404 });
  const name = imageDownloadName(new URL(request.url).searchParams.get("name"), image.type);
  return new Response(new Uint8Array(image.body), {
    headers: {
      "Content-Type": image.type,
      "Content-Length": String(image.body.byteLength),
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
