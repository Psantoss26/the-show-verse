// backend/src/community/sentiment.js
import { extractJsonText, nvidiaChat, nvidiaEnabled } from '../lib/nvidia.js';

const POS_PATTERNS = [
  { re: /\b(masterpiece|obra maestra)\b/i, es: 'Considerada una obra maestra', en: 'Considered a masterpiece' },
  { re: /\b(best|mejor|amazing|incre[ií]ble|brilliant|genial)\b/i, es: 'Valoración entusiasta de la comunidad', en: 'Enthusiastic response from the community' },
  { re: /\b(acting|actuaci[oó]n|performance|interpretaci[oó]n)\b/i, es: 'Interpretaciones muy elogiadas', en: 'Widely praised performances' },
  { re: /\b(soundtrack|score|banda sonora|m[uú]sica)\b/i, es: 'La banda sonora destaca', en: 'The soundtrack stands out' },
  { re: /\b(visual|cinematography|fotograf[ií]a)\b/i, es: 'Apartado visual y fotografía sobresalientes', en: 'Outstanding visuals and cinematography' },
];
const NEG_PATTERNS = [
  { re: /\b(boring|aburrid|slow|lento|tedious)\b/i, es: 'Ritmo lento para parte del público', en: 'Slow pacing for some viewers' },
  { re: /\b(makes no sense|no tiene sentido|confusing|confus)\b/i, es: 'Tramas que a algunos les resultan confusas', en: 'Some find the plot confusing' },
  { re: /\b(too long|demasiado larg|overlong)\b/i, es: 'Se percibe como demasiado larga', en: 'Feels too long' },
  { re: /\b(disappoint|decepci[oó]n|weak|floj)\b/i, es: 'Expectativas no del todo cumplidas', en: "Doesn't fully live up to expectations" },
  { re: /\b(overrated|sobrevalorad)\b/i, es: 'Señalada por algunos como sobrevalorada', en: 'Seen by some as overrated' },
];

function collect(comments, patterns) {
  const out = [];
  const seen = new Set();
  for (const p of patterns) {
    if (out.length >= 5) break;
    if (comments.some((c) => p.re.test(c?.body || ''))) {
      if (!seen.has(p.es)) { seen.add(p.es); out.push({ text_es: p.es }); }
    }
  }
  return out;
}

export function buildHeuristicSentiment(comments = []) {
  const list = Array.isArray(comments) ? comments : [];
  return { good: collect(list, POS_PATTERNS), bad: collect(list, NEG_PATTERNS) };
}

export function buildSentimentPrompt({ comments = [], title = '' }) {
  const joined = comments.map((c, i) => `${i + 1}. ${String(c?.body || '').slice(0, 400)}`).join('\n');
  const system = [
    'IMPORTANTE: TODA tu respuesta debe estar redactada en ESPAÑOL (castellano), sin excepción,',
    'aunque los comentarios estén en inglés u otro idioma. Un valor en inglés es una respuesta INCORRECTA.',
    'Eres un analista experto de opiniones de cine y series (estilo Rotten Tomatoes / Trakt).',
    'A partir de comentarios de la comunidad, SINTETIZA los temas POSITIVOS y NEGATIVOS más recurrentes.',
    'REGLAS ESTRICTAS:',
    '1) Cada "text_es" es una frase en ESPAÑOL, corta, concreta y neutral (máx ~90 caracteres), sin comillas ni nombres de usuario.',
    '2) NO copies ni traduzcas literalmente frases de los comentarios: redacta tú un tema breve y general que resuma lo que varios opinan.',
    '3) 3 a 5 temas por lado (menos solo si no hay material). Si no hay críticas negativas claras, usa "bad":[].',
    '4) No inventes aspectos que nadie menciona.',
    'Ejemplo del ESTILO, IDIOMA y FORMATO esperados (no lo copies literalmente):',
    '{"good":[{"text_es":"La actuación protagonista es memorable e intensa"},{"text_es":"La banda sonora refuerza la tensión"}],'
      + '"bad":[{"text_es":"El ritmo se hace lento en la parte central"}]}',
    'Responde ÚNICAMENTE con ese JSON en español, sin texto adicional.',
  ].join(' ');
  const user = `Título de la obra: ${title || '(desconocido)'}\n`
    + `Comentarios de la comunidad (analízalos y sintetiza los temas recurrentes, SIEMPRE en español):\n${joined}\n\n`
    + 'Recuerda: cada "text_es" debe estar en ESPAÑOL.';
  return { system, user };
}

function clampSide(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x) => (typeof x === 'string' ? { text_es: x } : x))
    .filter((x) => x && typeof x.text_es === 'string' && x.text_es.trim())
    .map((x) => ({ text_es: x.text_es.trim() }))
    .slice(0, 5);
}

export function parseSentimentResponse(text) {
  if (!text) return null;
  let obj = null;
  try { obj = JSON.parse(text); } catch {
    const m = String(text).match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { obj = JSON.parse(m[0]); } catch { return null; }
  }
  if (!obj || typeof obj !== 'object') return null;
  const good = clampSide(obj.good);
  const bad = clampSide(obj.bad);
  if (!good.length && !bad.length) return null;
  return { good, bad };
}

// Las frases del heurístico son fijas: su inglés sale de aquí y no se guarda.
const HEURISTIC_EN = new Map([...POS_PATTERNS, ...NEG_PATTERNS].map((p) => [p.es, p.en]));
const englishOf = (item) => item?.text_en || HEURISTIC_EN.get(item?.text_es) || '';

const MAX_SIDE = 8; // temas de Trakt que se guardan por lado

/** Temas de Trakt (en inglés) con su traducción: `translated[i]` es la de `texts[i]`. */
export function pairSentimentTexts(texts, translated) {
  return texts
    .map((text, i) => ({ text_es: String(translated[i] || '').trim(), text_en: text }))
    .filter((x) => x.text_es)
    .slice(0, MAX_SIDE);
}

/**
 * El español ya guardado de un lado, para no volver a traducirlo; null si no
 * tiene los mismos temas en número que los originales.
 */
export function savedSpanishTexts(saved, texts) {
  const spanish = (Array.isArray(saved) ? saved : []).map((x) => x?.text_es).filter(Boolean);
  return spanish.length === Math.min(texts.length, MAX_SIDE) ? spanish : null;
}

/** Filas de Trakt guardadas antes de conservar el original en inglés. */
export function needsEnglishSentiment(row) {
  if (row?.provider !== 'trakt') return false;
  return [row.good, row.bad].flat().some((item) => item?.text_es && !englishOf(item));
}

// `sentiment_en` solo va si se tiene: sin él, la web enseña el español.
export function sentimentRowToApi(row, commentCount = 0) {
  const map = (arr) => (Array.isArray(arr) ? arr : [])
    .filter((x) => x?.text_es)
    .map((x) => {
      const en = englishOf(x);
      return { sentiment_es: x.text_es, ...(en ? { sentiment_en: en } : {}) };
    });
  return { good: map(row?.good), bad: map(row?.bad), comment_count: Number(commentCount) || 0 };
}

// ── generador con la API de modelos de NVIDIA ──
// Va en segundo plano (el heurístico ya se ha servido), así que admite esperar
// a la reserva, que es más lenta.
const NVIDIA_SENTIMENT_TIMEOUT_MS = Number(process.env.NVIDIA_SENTIMENT_TIMEOUT_MS) || 60000;

// Returns { good, bad, provider, model } or null (el llamador se queda con el heurístico).
// Comments = [{ body }].
export async function generateSentiment({ comments, title }, { env = process.env, fetchImpl } = {}) {
  if (!Array.isArray(comments) || comments.length === 0) return null;
  if (!nvidiaEnabled(env)) return null;
  const prompt = buildSentimentPrompt({ comments, title });
  try {
    const { content, model } = await nvidiaChat({
      ...prompt,
      temperature: 0.3,
      maxTokens: 800,
      timeoutMs: NVIDIA_SENTIMENT_TIMEOUT_MS,
      totalTimeoutMs: NVIDIA_SENTIMENT_TIMEOUT_MS * 2,
      env,
      ...(fetchImpl ? { fetchImpl } : {}),
    });
    const parsed = parseSentimentResponse(extractJsonText(content));
    return parsed ? { ...parsed, provider: 'nvidia', model } : null;
  } catch (err) {
    console.warn('[sentiment] NVIDIA sin respuesta:', err?.kind || err?.name || 'error');
    return null;
  }
}
