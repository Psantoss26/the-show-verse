import { tr } from "../language/activeLanguage.js";

export function translateMediaType(type) {
    if (type === 'movie') return tr("Película");
    if (type === 'tv') return tr("Serie");
    return tr("Otro");
  }
  