// Cuentas que pueden elegir idioma: los ids de LANGUAGE_PILOT_USER_IDS
// (separados por comas). Vacía, nadie.
export function canChooseLanguage(userId, env = process.env) {
  const id = String(userId || '').toLowerCase();
  if (!id) return false;
  return String(env.LANGUAGE_PILOT_USER_IDS || '')
    .split(',')
    .some((value) => value.trim().toLowerCase() === id);
}
