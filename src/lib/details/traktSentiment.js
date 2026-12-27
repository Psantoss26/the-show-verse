// src/lib/details/traktSentiment.js
// Lista de sentimientos de Trakt («lo que gusta / lo que no») sin repetidos, en
// el idioma elegido; lo que solo está en español se enseña en español.
import { contentLocale } from "../language/activeLanguage.js";

function normalizeSentimentKey(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function formatTraktSentimentList(items = [], max = 4) {
  const seen = new Set();
  const out = [];
  const english = contentLocale() === "en-US";

  for (const item of Array.isArray(items) ? items : []) {
    const text = String((english && item?.sentiment_en) || item?.sentiment_es || "").trim();
    const key = normalizeSentimentKey(text);
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= max) break;
  }

  return out;
}
