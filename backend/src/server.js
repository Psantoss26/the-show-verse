// src/server.js
// Punto de entrada del servidor Fastify

import './config/load-env.js';
import './config/outbound-network.js';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyCookie from '@fastify/cookie';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import { sql } from 'drizzle-orm';

import { getAllowedOrigins, validateRuntimeEnv } from './config/env.js';
import { db, closeDb } from './db/client.js';
import { openApiDocument } from './docs/openapi.js';
import authPlugin from './plugins/auth.js';
import levelInvalidationPlugin from './plugins/levelInvalidation.js';
import pushDispatchPlugin from './plugins/pushDispatch.js';
import requestLogPlugin from './plugins/requestLog.js';
import authRoutes from './routes/auth.js';
import favoritesRoutes from './routes/favorites.js';
import watchlistRoutes from './routes/watchlist.js';
import historyRoutes from './routes/history.js';
import progressRoutes from './routes/progress.js';
import ratingsRoutes from './routes/ratings.js';
import listsRoutes from './routes/lists.js';
import itemsRoutes from './routes/items.js';
import tmdbRoutes from './routes/tmdb.js';
import importRoutes from './routes/import.js';
import statsRoutes from './routes/stats.js';
import usersRoutes from './routes/users.js';
import publicUsersRoutes from './routes/publicUsers.js';
import dashboardRoutes from './routes/dashboard.js';
import calendarRoutes from './routes/calendar.js';
import communityRoutes from './routes/community.js';
import pushRoutes from './routes/push.js';
import levelRoutes from './routes/level.js';
import streamingDetectionsRoutes from './routes/streamingDetections.js';
import letterboxdPushRoutes from './routes/letterboxdPush.js';
import billingRoutes from './routes/billing.js';
import adminRoutes from './routes/admin.js';
import widgetsRoutes from './routes/widgets.js';
import { refreshAllPools } from './dashboard/pools.js';
import { syncAllLetterboxdAccounts } from './lib/letterboxdSync.js';
import { runSocialBotsTick } from './lib/socialBots.js';

import { closeRedis, getRedis } from './lib/redis.js';

const isDev = process.env.NODE_ENV !== 'production';
validateRuntimeEnv();

const allowedOrigins = getAllowedOrigins();
const defaultDevOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000'];

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const origins = allowedOrigins.length > 0 ? allowedOrigins : defaultDevOrigins;
  return origins.includes(origin);
}

const fastify = Fastify({
  logger: {
    level: isDev ? 'info' : 'warn',
    transport: isDev
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
  },
  trustProxy: true, // Necesario para obtener IP real detrás de Nginx/Vercel
});

// ────────────────────────────────────────────
// Plugins de seguridad
// ────────────────────────────────────────────
await fastify.register(fastifyHelmet, {
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

await fastify.register(fastifyCors, {
  origin: (origin, cb) => {
    if (isAllowedOrigin(origin)) return cb(null, true);
    return cb(new Error(`CORS origin not allowed: ${origin}`), false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

await fastify.register(fastifyCookie, {
  secret: process.env.JWT_ACCESS_SECRET || 'dev-cookie-secret',
});

// ────────────────────────────────────────────
// API documentation
// ────────────────────────────────────────────
await fastify.register(fastifySwagger, {
  mode: 'static',
  specification: {
    document: openApiDocument,
  },
});

await fastify.register(fastifySwaggerUi, {
  routePrefix: '/docs',
  uiConfig: {
    docExpansion: 'list',
    deepLinking: true,
    persistAuthorization: true,
  },
  staticCSP: true,
  transformStaticCSP: (header) => header,
});



// ────────────────────────────────────────────
// Plugin de autenticación
// ────────────────────────────────────────────
await fastify.register(authPlugin);

// Caduca la caché de nivel cuando una mutación cambia algo que da XP. Va después
// de authPlugin porque necesita req.user.
await fastify.register(levelInvalidationPlugin);

// Notificaciones del dispositivo tras un visto o un progreso sincronizado.
await fastify.register(pushDispatchPlugin);

// Registro de peticiones para las estadísticas del administrador (request_log).
await fastify.register(requestLogPlugin);

// Cuentas exentas del rate limit global. Se comprueba el EMAIL además del
// username: la cuenta que entra con Google no tiene por qué llamarse igual, y
// con solo el username el límite de 200/min seguía aplicándose a esa sesión.
// Se pueden añadir más con RATE_LIMIT_ALLOWLIST (emails o usernames separados
// por comas).
const RATE_LIMIT_ALLOWLIST = new Set(
  ['psantos26', 'pablosantoshernandez26@gmail.com', ...(process.env.RATE_LIMIT_ALLOWLIST || '').split(',')]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

function isHealthProbe(req) {
  const path = String(req.url || '').split('?')[0];
  return path === '/ready' || path === '/health';
}

function isRateLimitExempt(user) {
  if (!user) return false;
  const username = String(user.username || '').toLowerCase();
  const email = String(user.email || '').toLowerCase();
  return (
    (username && RATE_LIMIT_ALLOWLIST.has(username)) ||
    (email && RATE_LIMIT_ALLOWLIST.has(email))
  );
}

// Rate limiting global (ejecutado en preHandler para tener req.user disponible)
// Límite por minuto: por CUENTA con sesión (identificada y responsable: la
// copia sin conexión y la navegación normal comparten este cupo, con 200 se lo
// comían entre las dos) y por VISITANTE sin ella (su IP real: Next la reenvía,
// ver clientIpHeaders en el frontend).
const RATE_LIMIT_PER_USER = 600;
const RATE_LIMIT_PER_ANON = 200;

await fastify.register(fastifyRateLimit, {
  max: (req) => (req.user ? RATE_LIMIT_PER_USER : RATE_LIMIT_PER_ANON),
  timeWindow: '1 minute',
  hook: 'preHandler',
  // Las sondas de salud NUNCA se limitan: la app (service worker) decide con
  // /ready si el servidor está caído, y un 429 en ella la pasaba entera a modo
  // sin conexión durante 15 s («no hay copia guardada en este dispositivo»).
  allowList: (req) => isHealthProbe(req) || isRateLimitExempt(req.user),
  redis: await (async () => {
    try {
      const r = getRedis();
      if (!r) return null;
      await r.ping();
      return r;
    } catch {
      return null; // Fallback a memoria si Redis no está disponible
    }
  })(),
  keyGenerator: (req) => req.user?.id || req.ip, // Por usuario si está autenticado
  // `statusCode` ES OBLIGATORIO AQUÍ.
  //
  // El plugin LANZA lo que devuelva esta función y Fastify saca el código de
  // `err.statusCode` (ver defaultErrorResponse en @fastify/rate-limit). Sin él,
  // el throttling salía por la puerta del 500: los logs decían «error del
  // servidor» cuando en realidad era rate limit, y ningún manejador de 429 del
  // frontend (hay varios, con reintentos y backoff) llegaba a enterarse.
  // `context.statusCode` es 429 (o 403 si algún día se activa `ban`).
  errorResponseBuilder: (_req, context) => ({
    statusCode: context.statusCode,
    error: 'Too Many Requests',
    message: `Rate limit exceeded. Please wait ${context.after} before retrying.`,
  }),
});

// ────────────────────────────────────────────
// ────────────────────────────────────────────
// Health check & Root
// ────────────────────────────────────────────
fastify.get('/', async () => ({
  name: 'The Show Verse API',
  version: '1.0.0',
  status: 'online',
  health: '/health',
  ready: '/ready',
  docs: '/docs',
  openapi: '/openapi.json',
}));

fastify.get('/health', async () => ({
  status: 'ok',
  version: '1.0.0',
  timestamp: new Date().toISOString(),
}));

fastify.get('/ready', async (req, reply) => {
  const checks = {
    database: 'unknown',
    redis: process.env.REDIS_URL ? 'unknown' : 'disabled',
  };
  const errors = {};

  try {
    await db.execute(sql`select 1`);
    checks.database = 'ok';
  } catch (err) {
    checks.database = 'error';
    errors.database = err.message;
  }

  if (process.env.REDIS_URL) {
    try {
      const redis = getRedis();
      await redis.ping();
      checks.redis = 'ok';
    } catch (err) {
      checks.redis = 'error';
      errors.redis = err.message;
    }
  }

  const ready = checks.database === 'ok' && checks.redis !== 'error';

  return reply.status(ready ? 200 : 503).send({
    status: ready ? 'ready' : 'not_ready',
    checks,
    ...(Object.keys(errors).length > 0 && { errors }),
    timestamp: new Date().toISOString(),
  });
});

fastify.get('/openapi.json', async () => fastify.swagger());

// ────────────────────────────────────────────
// Rutas de la API v1
// ────────────────────────────────────────────
const apiV1 = async (app) => {
  app.register(authRoutes, { prefix: '/auth' });
  app.register(favoritesRoutes, { prefix: '/favorites' });
  app.register(watchlistRoutes, { prefix: '/watchlist' });
  app.register(historyRoutes, { prefix: '/history' });
  app.register(progressRoutes, { prefix: '/progress' });
  app.register(ratingsRoutes, { prefix: '/ratings' });
  app.register(listsRoutes, { prefix: '/lists' });
  app.register(itemsRoutes, { prefix: '/items' });
  app.register(tmdbRoutes, { prefix: '/tmdb' });
  app.register(importRoutes, { prefix: '/import' });
  app.register(statsRoutes, { prefix: '/stats' });
  app.register(publicUsersRoutes, { prefix: '/users/public' });
  // Antes de usersRoutes: /users/level/catalog es estático y no debe caer en el
  // comodín /users/:username de las secciones de perfil.
  app.register(levelRoutes, { prefix: '/users' });
  app.register(usersRoutes, { prefix: '/users' });
  app.register(dashboardRoutes, { prefix: '/dashboard' });
  app.register(calendarRoutes, { prefix: '/calendar' });
  app.register(communityRoutes, { prefix: '/community' });
  app.register(pushRoutes, { prefix: '/push' });
  app.register(streamingDetectionsRoutes, { prefix: '/streaming' });
  app.register(letterboxdPushRoutes, { prefix: '/letterboxd' });
  app.register(billingRoutes, { prefix: '/billing' });
  app.register(adminRoutes, { prefix: '/admin' });
  app.register(widgetsRoutes, { prefix: '/widgets' });
};

await fastify.register(apiV1, { prefix: '/v1' });

// ────────────────────────────────────────────
// 404 handler global
// ────────────────────────────────────────────
fastify.setNotFoundHandler((req, reply) => {
  reply.status(404).send({
    error: 'Not Found',
    message: `Route ${req.method} ${req.url} not found`,
  });
});

// ────────────────────────────────────────────
// Error handler global
// ────────────────────────────────────────────
fastify.setErrorHandler((err, req, reply) => {
  fastify.log.error(err);

  const status = err.statusCode || err.status || 500;
  reply.status(status).send({
    error: err.message || 'Internal Server Error',
    ...(isDev && { stack: err.stack }),
  });
});

// ────────────────────────────────────────────
// Arrancar servidor
// ────────────────────────────────────────────
const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

try {
  await fastify.listen({ port: PORT, host: HOST });
  console.log(`\n🚀 The Show Verse API running at http://${HOST}:${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`🗄️  Database: ${process.env.DATABASE_URL ? '✅ Connected' : '⚠️  DATABASE_URL not set'}`);
  console.log(`⚡ Redis: ${process.env.REDIS_URL ? '✅ Configured' : '⚠️  REDIS_URL not set (cache disabled)'}\n`);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}

// ────────────────────────────────────────────
// Precalentado de pools de dashboards
// La primera petición a un dashboard reconstruye los pools (decenas de llamadas a
// TMDB) si la caché está fría → carga lenta tras un deploy o al expirar. Aquí los
// calentamos en segundo plano al arrancar (sin bloquear el boot) y, después, de
// forma periódica para que estén siempre listos antes de que llegue el usuario.
// refreshAllPools solo reconstruye los que faltan o han caducado.
// Ajustable con DASHBOARD_POOL_WARM_MS (0 para desactivar).
// ────────────────────────────────────────────
const POOL_WARM_INTERVAL_MS =
  process.env.DASHBOARD_POOL_WARM_MS !== undefined
    ? Number(process.env.DASHBOARD_POOL_WARM_MS)
    : 6 * 60 * 60 * 1000; // 6 h

const warmDashboardPools = () => {
  refreshAllPools()
    .then(({ built }) => {
      if (built > 0) fastify.log.info({ built }, 'dashboard pools warmed');
    })
    .catch((err) => fastify.log.warn({ err }, 'dashboard pool warming failed'));
};

// Con DASHBOARD_POOL_WARM_MS=0 se desactiva TODO el calentado (arranque incluido),
// útil en local/dev para no gastar egress contra la BD de producción.
if (Number.isFinite(POOL_WARM_INTERVAL_MS) && POOL_WARM_INTERVAL_MS > 0) {
  // Calentar al arrancar (en segundo plano, no bloquea el listen).
  warmDashboardPools();
  const warmTimer = setInterval(warmDashboardPools, POOL_WARM_INTERVAL_MS);
  warmTimer.unref?.(); // no impedir el cierre del proceso
}

// ────────────────────────────────────────────
// Sincronización con Letterboxd
// Lee el RSS público de cada cuenta conectada y añade los visionados y
// puntuaciones nuevos (lib/letterboxdSync). La primera pasada espera un poco
// para no competir con el arranque.
// Ajustable con LETTERBOXD_SYNC_MS (0 para desactivar).
// ────────────────────────────────────────────
const LETTERBOXD_SYNC_INTERVAL_MS =
  process.env.LETTERBOXD_SYNC_MS !== undefined
    ? Number(process.env.LETTERBOXD_SYNC_MS)
    : 2 * 60 * 60 * 1000; // 2 h

let letterboxdSyncRunning = false;
const runLetterboxdSync = () => {
  if (letterboxdSyncRunning) return;
  letterboxdSyncRunning = true;
  syncAllLetterboxdAccounts(fastify.log)
    .catch((err) => fastify.log.warn({ err }, 'letterboxd sync failed'))
    .finally(() => {
      letterboxdSyncRunning = false;
    });
};

if (Number.isFinite(LETTERBOXD_SYNC_INTERVAL_MS) && LETTERBOXD_SYNC_INTERVAL_MS > 0) {
  setTimeout(runLetterboxdSync, 2 * 60 * 1000).unref?.();
  setInterval(runLetterboxdSync, LETTERBOXD_SYNC_INTERVAL_MS).unref?.();
}

// ────────────────────────────────────────────
// Usuarios automáticos de Social
// Unas pocas cuentas ven estrenos y episodios nuevos a lo largo del día
// (lib/socialBots). El tic solo calcula en memoria y toca la BD cuando a alguna
// le toca actuar (~20 veces al día); los títulos salen de los pools cacheados.
// Activo por defecto solo en producción. SOCIAL_BOTS_MS ajusta el tic (0 lo
// desactiva; en local, ponerlo > 0 lo activa).
// ────────────────────────────────────────────
const SOCIAL_BOTS_INTERVAL_MS =
  process.env.SOCIAL_BOTS_MS !== undefined
    ? Number(process.env.SOCIAL_BOTS_MS)
    : isDev ? 0 : 10 * 60 * 1000; // 10 min

let socialBotsRunning = false;
const runSocialBots = () => {
  if (socialBotsRunning) return;
  socialBotsRunning = true;
  runSocialBotsTick({ log: fastify.log })
    .catch((err) => fastify.log.warn({ err }, 'social bots tick failed'))
    .finally(() => {
      socialBotsRunning = false;
    });
};

if (Number.isFinite(SOCIAL_BOTS_INTERVAL_MS) && SOCIAL_BOTS_INTERVAL_MS > 0) {
  setTimeout(runSocialBots, 3 * 60 * 1000).unref?.();
  setInterval(runSocialBots, SOCIAL_BOTS_INTERVAL_MS).unref?.();
}

// ────────────────────────────────────────────
// Keepalive de BD/Redis
// Un ping ligero periódico mantiene vivas las conexiones a Postgres/Redis. Con
// el stack autoalojado (contenedores en el NAS) no se suspenden, pero el
// keepalive evita reconexiones tras periodos de inactividad y sirve igual si
// algún día se pusiera una BD/caché remota delante.
// Ajustable con DB_KEEPALIVE_MS (0 para desactivar).
// ────────────────────────────────────────────
const KEEPALIVE_INTERVAL_MS =
  process.env.DB_KEEPALIVE_MS != null ? Number(process.env.DB_KEEPALIVE_MS) : 4 * 60 * 1000;

let keepAliveTimer = null;
if (Number.isFinite(KEEPALIVE_INTERVAL_MS) && KEEPALIVE_INTERVAL_MS > 0) {
  keepAliveTimer = setInterval(async () => {
    try {
      await db.execute(sql`select 1`);
    } catch (err) {
      fastify.log.warn({ err: err?.message }, 'DB keepalive ping failed');
    }
    if (process.env.REDIS_URL) {
      try {
        await getRedis().ping();
      } catch (err) {
        fastify.log.warn({ err: err?.message }, 'Redis keepalive ping failed');
      }
    }
  }, KEEPALIVE_INTERVAL_MS);
  // No mantener vivo el proceso solo por este temporizador.
  keepAliveTimer.unref?.();
  console.log(`💓 Keepalive de BD/Redis activo cada ${Math.round(KEEPALIVE_INTERVAL_MS / 1000)}s`);
}

// Graceful shutdown
async function shutdown(signal) {
  console.log(`${signal} received. Shutting down gracefully...`);
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  await fastify.close();
  await closeRedis();
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
