import { eq } from 'drizzle-orm';
import { userPreferences } from '../db/schema.js';

// Idioma de quien no ha elegido ninguno (igual que en contentLanguage.js de la web).
const DEFAULT_LANGUAGE = 'en';

const supported = (value) => {
  const language = String(value || '').toLowerCase().split('-')[0];
  return ['es', 'en'].includes(language) ? language : null;
};

/** Idioma de la web elegido en Ajustes ('es' | 'en'), para lo que sale sin petición suya (push). */
export async function viewerLanguage(db, userId) {
  const [row] = await db
    .select({ language: userPreferences.language })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return supported(row?.language) || DEFAULT_LANGUAGE;
}

// Idioma de portadas de quien mira ('es' | 'en'), con el mismo criterio que la
// web (contentLanguage.js). null sin sesión: el orden de siempre.
export async function viewerArtLanguage(db, userId) {
  if (!userId) return null;
  const [row] = await db
    .select({ language: userPreferences.language, uiSettings: userPreferences.uiSettings })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return supported(row?.uiSettings?.artLanguage) || supported(row?.language) || DEFAULT_LANGUAGE;
}
