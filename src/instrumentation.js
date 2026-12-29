// Se ejecuta una vez al arrancar el servidor de Next.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { configureOutboundNetwork } = await import("./lib/server/outboundNetwork.js");
    configureOutboundNetwork();
    if (process.env.NODE_ENV === "production") {
      // Sin `await`: el servidor no escucha hasta que esto termina.
      const { warmPublicRoutes } = await import("./lib/server/warmPublicRoutes.js");
      warmPublicRoutes();
    }
  }
}
