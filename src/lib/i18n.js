"use client";

import { useCallback } from "react";
import { translateKey } from "./i18nKeys";
import { useLanguage } from "./language/LanguageProvider";

/** `lang` fija el idioma: lo usan las páginas que aún no están traducidas. */
export function useTranslation({ lang: fixed } = {}) {
  const { lang: active } = useLanguage();
  const lang = fixed || active;
  const t = useCallback((key, defaultText) => translateKey(lang, key, defaultText), [lang]);
  return { t, lang };
}
