// src/lib/details/awardsText.js

import { SPANISH } from "../language/spanish.js";
import { tr } from "../language/activeLanguage.js";

function toNumber(value) {
  const parsed = Number(String(value || "").replace(/[^\d]/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function compactCount(value, singular, plural, t) {
  const number = toNumber(value);
  if (!number) return null;
  return `${number} ${t(number === 1 ? singular : plural)}`;
}

function awardNameLabel(name = "") {
  const normalized = String(name).toLowerCase();

  if (/oscar|academy award/.test(normalized)) return "Oscar";
  if (/primetime emmy|emmy/.test(normalized)) return "Emmy";
  if (/golden globe/.test(normalized)) return tr("Globo de Oro");
  if (/bafta/.test(normalized)) return "BAFTA";
  if (/goya/.test(normalized)) return "Goya";
  if (/cesar|césar/.test(normalized)) return "César";

  return "premio";
}

// "4 Oscar" en español, "4 Oscars" en inglés.
function namedAwards(count, label, { lang, t }) {
  if (label === "premio") return t(count > 1 ? "premios" : "premio");
  const name = t(label);
  return lang === "en" && count > 1 ? `${name}s` : name;
}

export function formatDashboardAwards(rawAwards, language = SPANISH) {
  const { t } = language;
  const raw = String(rawAwards || "").trim();
  if (!raw || /^(awards:\s*)?n\/a$/i.test(raw)) return null;

  const text = raw.replace(/\s+/g, " ");
  const parts = [];

  const wonSpecial = text.match(
    /\bWon\s+(\d+)\s+([^\.]+?)(?: Awards?)?(?:\.|$)/i,
  );
  const nominatedSpecial = text.match(
    /\bNominated\s+for\s+(\d+)\s+([^\.]+?)(?: Awards?)?(?:\.|$)/i,
  );
  const totals = text.match(
    /(\d+)\s+wins?\s*&\s*(\d+)\s+nominations?(?:\s+total)?/i,
  );
  const winsOnly = !totals ? text.match(/\b(\d+)\s+wins?\b/i) : null;
  const nominationsOnly = !totals
    ? text.match(/\b(\d+)\s+nominations?\b/i)
    : null;

  if (wonSpecial) {
    const count = toNumber(wonSpecial[1]);
    const label = awardNameLabel(wonSpecial[2]);
    if (count) {
      parts.push(`${count} ${namedAwards(count, label, language)}`);
    }
  } else if (nominatedSpecial) {
    const count = toNumber(nominatedSpecial[1]);
    const label = awardNameLabel(nominatedSpecial[2]);
    if (count) {
      parts.push(
        t(count === 1 ? "{count} nominación {label}" : "{count} nominaciones {label}", {
          count,
          // En inglés el nombre va delante y en singular: "2 Oscar nominations".
          label: language.lang === "en" ? t(label) : namedAwards(count, label, language),
        }),
      );
    }
  }

  if (totals) {
    const wins = compactCount(totals[1], "premio", "premios", t);
    const nominations = compactCount(
      totals[2],
      tr("nominación"),
      "nominaciones",
      t,
    );
    if (wins) parts.push(wins);
    if (nominations) parts.push(nominations);
  } else {
    const wins = winsOnly ? compactCount(winsOnly[1], "premio", "premios", t) : null;
    const nominations = nominationsOnly
      ? compactCount(nominationsOnly[1], tr("nominación"), "nominaciones", t)
      : null;
    if (wins) parts.push(wins);
    if (nominations) parts.push(nominations);
  }

  if (!parts.length) return t("Reconocida en premios");

  return parts.slice(0, 3).join(" · ");
}

// Texto de premios de OMDb, o null si no hay («N/A» o vacío).
export function normalizeOmdbAwards(value) {
  const text = String(value || "").trim();
  if (!text || text === "N/A") return null;
  return text;
}
