import { activeLanguage, tr } from "../language/activeLanguage.js";

// Datos de la vista lateral del reparto (details/sectionSheet): el equipo
// técnico de TMDb agrupado por departamento, con una entrada por persona y
// sus trabajos, en español.
//
// `crew` es el de /credits (películas: { job, department }) o el de
// /aggregate_credits (series: { jobs: [{ job, episode_count }], department,
// total_episode_count }).

const DEPARTMENTS = [
  // Creadores de una serie: TMDb no los incluye en los créditos del equipo
  // (vienen en `created_by`), se añaden aparte y van los primeros.
  ["Creator", "Creación"],
  ["Directing", "Dirección"],
  ["Writing", "Guion"],
  ["Production", "Producción"],
  ["Camera", "Fotografía"],
  ["Editing", "Montaje"],
  ["Sound", "Sonido"],
  ["Art", "Arte"],
  ["Costume & Make-Up", "Vestuario y maquillaje"],
  ["Visual Effects", "Efectos visuales"],
  ["Lighting", "Iluminación"],
  ["Crew", "Equipo"],
];
const DEPARTMENT_LABELS = new Map(DEPARTMENTS);
/** Títulos de los grupos: se pintan con t(), así que cada uno va en language/en.js. */
export const CREW_DEPARTMENT_LABELS = DEPARTMENTS.map(([, label]) => label);
const DEPARTMENT_ORDER = new Map(DEPARTMENTS.map(([key], index) => [key, index]));

const JOBS = {
  Director: "Director",
  "Co-Director": "Codirector",
  get Screenplay() { return tr("Guion"); },
  get Writer() { return tr("Guionista"); },
  get Teleplay() { return tr("Guion de televisión"); },
  get Story() { return tr("Historia"); },
  Novel: "Novela",
  get Characters() { return tr("Personajes"); },
  get Creator() { return tr("Creador"); },
  get Producer() { return tr("Productor"); },
  get "Executive Producer"() { return tr("Productor ejecutivo"); },
  get "Co-Producer"() { return tr("Coproductor"); },
  get "Co-Executive Producer"() { return tr("Coproductor ejecutivo"); },
  get "Associate Producer"() { return tr("Productor asociado"); },
  get "Line Producer"() { return tr("Productor de línea"); },
  get "Supervising Producer"() { return tr("Productor supervisor"); },
  Casting: "Casting",
  get "Original Music Composer"() { return tr("Música original"); },
  get "Music Supervisor"() { return tr("Supervisión musical"); },
  get "Director of Photography"() { return tr("Director de fotografía"); },
  get Editor() { return tr("Montaje"); },
  get "Production Design"() { return tr("Diseño de producción"); },
  get "Art Direction"() { return tr("Dirección de arte"); },
  get "Set Decoration"() { return tr("Decoración"); },
  get "Costume Design"() { return tr("Diseño de vestuario"); },
  get "Makeup Artist"() { return tr("Maquillaje"); },
  get "Visual Effects Supervisor"() { return tr("Supervisión de efectos visuales"); },
  get "Sound Designer"() { return tr("Diseño de sonido"); },
  get "Stunt Coordinator"() { return tr("Coordinación de especialistas"); },
  get "Script Coordinator"() { return tr("Coordinación de guion"); },
  get "Script Supervisor"() { return tr("Supervisión de guion"); },
  get "First Assistant Director"() { return tr("Primer ayudante de dirección"); },
  get "Second Assistant Director"() { return tr("Segundo ayudante de dirección"); },
  get "Assistant Director"() { return tr("Ayudante de dirección"); },
  get "Staff Writer"() { return tr("Guionista de plantilla"); },
  get "Story Editor"() { return tr("Editor de historia"); },
  get "Executive Story Editor"() { return tr("Editor ejecutivo de historia"); },
  get "Consulting Producer"() { return tr("Productor consultor"); },
  get "Casting Director"() { return tr("Director de casting"); },
  get "Music"() { return tr("Música"); },
  "Composer": "Compositor",
  get "Sound Mixer"() { return tr("Mezcla de sonido"); },
  get "Supervising Sound Editor"() { return tr("Supervisión de edición de sonido"); },
  get "Camera Operator"() { return tr("Operador de cámara"); },
  get "Production Manager"() { return tr("Jefe de producción"); },
};

// Trabajos principales de cada departamento: van delante del resto (TMDb da
// los créditos en otro orden: en «Dirección» salían antes los ayudantes que
// el director).
const KEY_JOBS = [
  "Creator",
  "Director",
  "Co-Director",
  "Screenplay",
  "Writer",
  "Teleplay",
  "Story",
  "Novel",
  "Executive Producer",
  "Producer",
  "Original Music Composer",
  "Director of Photography",
  "Editor",
  "Casting",
  "Production Design",
  "Costume Design",
];
const KEY_JOB_RANK = new Map(KEY_JOBS.map((job, index) => [job, index]));

function jobRank(person) {
  return Math.min(...person.jobs.map((job) => KEY_JOB_RANK.get(job.job) ?? KEY_JOBS.length));
}

/** Trabajo de TMDb en español (o tal cual si no se conoce); en inglés, el de TMDb. */
export function crewRoleLabel(job, lang = activeLanguage().lang) {
  if (lang === "en") return job || "";
  return JOBS[job] || job || "";
}

/**
 * [{ department, label, people: [{ id, name, profile_path, jobs: [{ job,
 * episodes }], episodes }] }] ordenado por departamento; dentro, por episodios
 * Dentro de cada departamento, primero los trabajos principales (director,
 * guion, producción…), luego por episodios (series) y luego por el orden de
 * TMDb.
 *
 * `creators`: los creadores de una serie ({ id, name, profile_path }), que
 * forman el grupo «Creación».
 */
export function buildCrewGroups(crew, { creators = [] } = {}) {
  const groups = new Map();
  const members = [
    ...(Array.isArray(creators) ? creators : []).map((person) => ({ ...person, department: "Creator", job: "Creator" })),
    ...(Array.isArray(crew) ? crew : []),
  ];
  members.forEach((member, index) => {
    if (!member?.id || !member?.name) return;
    const department = member.department || "Crew";
    if (!groups.has(department)) groups.set(department, new Map());
    const people = groups.get(department);
    const jobs = Array.isArray(member.jobs)
      ? member.jobs.map((job) => ({ job: job?.job, episodes: Number(job?.episode_count) || null }))
      : [{ job: member.job, episodes: null }];
    const existing = people.get(member.id);
    if (existing) {
      for (const job of jobs) {
        if (job.job && !existing.jobs.some((item) => item.job === job.job)) existing.jobs.push(job);
      }
      existing.episodes = Math.max(existing.episodes || 0, Number(member.total_episode_count) || 0) || null;
      return;
    }
    people.set(member.id, {
      id: member.id,
      name: member.name,
      profile_path: member.profile_path || null,
      jobs: jobs.filter((job) => job.job),
      episodes: Number(member.total_episode_count) || null,
      index,
    });
  });

  return [...groups.entries()]
    .map(([department, people]) => ({
      department,
      label: DEPARTMENT_LABELS.get(department) || department,
      people: [...people.values()].sort(
        (a, b) => jobRank(a) - jobRank(b) || (b.episodes || 0) - (a.episodes || 0) || a.index - b.index,
      ),
    }))
    .sort((a, b) => (DEPARTMENT_ORDER.get(a.department) ?? 99) - (DEPARTMENT_ORDER.get(b.department) ?? 99));
}
