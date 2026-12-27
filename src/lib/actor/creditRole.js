import { tr } from "../language/activeLanguage.js";
import { crewRoleLabel } from "../details/sectionSheetData.js";

// Un título con varios trabajos los trae unidos (dedupePersonCredits).
const jobLabel = (job) => (job ? job.split(" · ").map((item) => crewRoleLabel(item)).join(" · ") : null);

/** Papel de la persona en el título, en el idioma activo: «como Walter White», su trabajo o ambos. */
export function creditRole(item) {
  if (item?.subtitle) return item.subtitle;
  const role = item?.character ? tr("como {value}", { value: item.character }) : null;
  return [role, jobLabel(item?.job)].filter(Boolean).join(" · ") || null;
}
