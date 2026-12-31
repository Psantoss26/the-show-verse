// «Mis plataformas»: las que el usuario tiene contratadas, elegidas en Ajustes
// (`uiSettings.streamingPlatforms`). Aquí solo sirven para dar un empujón a lo
// que puede ver ya; nunca esconden nada.
import { eq } from 'drizzle-orm';
import { userPreferences } from '../db/schema.js';
import { cardKey } from './ranking.js';

// Clave → ids de TMDb en España (los segundos son la marca o el id antiguo).
// Mismas claves que src/lib/streaming/myPlatforms.js en la web.
export const PLATFORM_PROVIDER_IDS = {
  netflix: [8],
  prime: [119],
  'hbo-max': [1899, 384],
  disney: [337],
  movistar: [2241, 149],
  crunchyroll: [283],
};
const KNOWN = new Set(Object.keys(PLATFORM_PROVIDER_IDS));

/** Plataformas elegidas; `[]` = sin elección (la web se comporta como siempre). */
export function readPlatforms(uiSettings) {
  const saved = uiSettings?.streamingPlatforms;
  return Array.isArray(saved) ? [...new Set(saved.filter((key) => KNOWN.has(key)))] : [];
}

export async function viewerPlatforms(db, userId) {
  if (!userId) return [];
  const [row] = await db
    .select({ uiSettings: userPreferences.uiSettings })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return readPlatforms(row?.uiSettings);
}

/**
 * Títulos (`movie:1`, `tv:2`…) que están en alguna de las plataformas. Lo que no
 * llegue a tiempo se queda sin empujón: la primera construcción de estos pools
 * no puede retener el dashboard, y sigue en segundo plano para la próxima vez.
 */
export async function loadPlatformTitles(platforms, mediaTypes, getPool, { timeoutMs = 1500 } = {}) {
  const titles = new Set();
  const reads = platforms
    .filter((key) => PLATFORM_PROVIDER_IDS[key])
    .flatMap((key) => mediaTypes.map(async (mediaType) => {
      const cards = await getPool(`platform:${key}`, mediaType).catch(() => []);
      for (const card of cards) titles.add(cardKey(card));
    }));
  if (!reads.length) return titles;
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); });
  await Promise.race([Promise.all(reads), timeout]);
  clearTimeout(timer);
  return new Set(titles);
}
