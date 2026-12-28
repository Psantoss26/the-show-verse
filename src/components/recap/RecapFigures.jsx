"use client";

// Fondos del recap: cada pantalla dibuja su propio dato en grande y tenue por
// detrás del texto. Van en una capa aparte de la pantalla (RecapStory) que se
// mueve más despacio al pasar de una a otra. Son decorativas: el dato ya está
// escrito en la pantalla.

import { motion, useReducedMotion } from "framer-motion";

import { tmdbImg } from "@/lib/recap/recapModel";
import { discRadii, episodeSteps, polar, treeRings, yearFraction } from "@/lib/recap/recapFigures";
import { BackdropFill, TEASER_FADE, recapStyles as styles, useTeaser } from "./recapUi";

const MINUTES_PER_DAY = 1440;
const DAYS_PER_YEAR = 365;
const DIAL_START = 0.67;

function Canvas({ children, viewBox = "0 0 200 200", className = "", preserveAspectRatio }) {
  return (
    <div className={`absolute ${className}`}>
      <svg viewBox={viewBox} preserveAspectRatio={preserveAspectRatio} className="h-full w-full overflow-visible">
        {children}
      </svg>
    </div>
  );
}

/** Arco de un anillo: `share` es la parte de la vuelta (0 a 1). */
function Arc({ radius, width, share, color, opacity }) {
  return (
    <circle
      cx="100"
      cy="100"
      r={radius}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={width}
      pathLength="100"
      strokeDasharray={share < 1 ? `${Math.max(0, share) * 100} 100` : undefined}
      transform="rotate(-90 100 100)"
    />
  );
}

function IntroFigure({ recap }) {
  const list = (recap.posterWall || []).filter((poster) => poster.textlessPosterPath);
  if (list.length < 6) return null;
  const columns = [0, 1, 2, 3].map((column) => list.filter((_, index) => index % 4 === column));
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute -inset-[20%] flex rotate-[-10deg] gap-[2.4cqw]">
        {columns.map((column, index) => {
          const items = column.length ? column : list;
          return (
            <div key={index} className="flex-1 overflow-hidden">
              <div className={`flex flex-col gap-[2.4cqw] ${index % 2 ? styles.columnDown : styles.columnUp}`}>
                {[...items, ...items, ...items, ...items].map((poster, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`${poster.key}-${i}`}
                    src={tmdbImg(poster.textlessPosterPath, "w185")}
                    alt=""
                    draggable={false}
                    loading={i < 6 ? "eager" : "lazy"}
                    className="aspect-[2/3] w-full rounded-[8px] object-cover"
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(8,8,12,0.55)_0%,rgba(8,8,12,0.88)_62%,#08080c_100%)]" />
    </div>
  );
}

/**
 * Los 365 días del año en un dial; en color, los que suman tus minutos. La
 * cuenta empieza a la izquierda: el lado derecho del dial queda fuera.
 */
function MinutesFigure({ recap, theme }) {
  const filled = Math.max(1, Math.round(recap.totals.minutes / MINUTES_PER_DAY));
  return (
    <Canvas className="-right-[52cqw] top-[8cqh] aspect-square w-[140cqw]">
      {Array.from({ length: DAYS_PER_YEAR }, (_, day) => {
        const on = day < filled;
        const [x1, y1] = polar(100, 100, on ? 62 : 80, DIAL_START + day / DAYS_PER_YEAR);
        const [x2, y2] = polar(100, 100, 97, DIAL_START + day / DAYS_PER_YEAR);
        return <line key={day} x1={x1} y1={y1} x2={x2} y2={y2} stroke={on ? theme.accent : theme.fg} strokeOpacity={on ? 0.75 : 0.2} strokeWidth={on ? 1.3 : 0.6} />;
      })}
    </Canvas>
  );
}

/** Cine y series como dos discos con el área de sus horas. */
function SplitFigure({ recap, theme }) {
  const { movies, episodes } = recap.totals;
  const [movieRadius, episodeRadius] = discRadii([movies.minutes, episodes.minutes], 72);
  return (
    <Canvas viewBox="0 0 100 178" preserveAspectRatio="xMidYMid slice" className="inset-0">
      <circle cx="88" cy="58" r={movieRadius} fill={theme.accent} fillOpacity="0.2" />
      <circle cx="70" cy="128" r={episodeRadius} fill={theme.accent2} fillOpacity="0.2" />
    </Canvas>
  );
}

/** El año como un camino, encendido entre tu primer y tu último visionado. */
function BookendsFigure({ recap, theme }) {
  const from = yearFraction(recap.firstOfYear?.date) ?? 0;
  const to = yearFraction(recap.lastOfYear?.date) ?? 1;
  const path = "M 14 30 C 120 34, 112 76, 50 90 S -18 142, 88 152";
  return (
    <Canvas viewBox="0 0 100 178" preserveAspectRatio="xMidYMid slice" className="inset-0">
      <path d={path} fill="none" stroke={theme.fg} strokeOpacity="0.12" strokeWidth="13" strokeLinecap="round" />
      <path
        d={path}
        fill="none"
        stroke={theme.accent}
        strokeOpacity="0.3"
        strokeWidth="13"
        pathLength="100"
        strokeDasharray={`0 ${from * 100} ${Math.max(0.5, (to - from) * 100)} 100`}
      />
    </Canvas>
  );
}

/** Los cinco géneros como arcos: el primero da casi la vuelta entera. */
function GenresFigure({ recap, theme }) {
  const top = recap.genres.top.slice(0, 5);
  const max = Math.max(1, ...top.map((genre) => genre.share));
  return (
    <Canvas className="-right-[58cqw] top-[12cqh] aspect-square w-[150cqw]">
      {top.map((genre, index) => (
        <Arc key={genre.name} radius={90 - index * 15} width={11} share={(genre.share / max) * 0.9} color={index ? theme.fg : theme.accent} opacity={index ? 0.12 : 0.3} />
      ))}
    </Canvas>
  );
}

/** Imagen del título del año: espera a que acabe la frase de avance. */
function TitleFigure({ card }) {
  const reduce = useReducedMotion();
  const teasing = useTeaser();
  return (
    <motion.div initial={false} animate={{ opacity: teasing ? 0 : 1 }} transition={{ duration: reduce ? 0 : TEASER_FADE }} className="absolute inset-0">
      <BackdropFill card={card} tint="#050505" />
    </motion.div>
  );
}

/** Una columna por serie, tan alta como sus horas. */
function TopShowsFigure({ recap, theme }) {
  const shows = recap.shows.top;
  const max = Math.max(1, ...shows.map((show) => show.minutes));
  return (
    <div className="absolute inset-x-0 bottom-0 flex h-[84cqh] items-end gap-[2cqw]">
      {shows.map((show, index) => (
        <div key={show.key} className="flex-1 rounded-t-[4cqw]" style={{ height: `${Math.max(4, (show.minutes / max) * 100)}%`, background: index ? theme.fg : theme.accent, opacity: index ? 0.09 : 0.22 }} />
      ))}
    </div>
  );
}

/** Un anillo por película, relleno hasta su nota. */
function TopMoviesFigure({ recap, theme }) {
  return (
    <Canvas className="-left-[46cqw] bottom-[2cqh] aspect-square w-[150cqw]">
      {recap.movies.top.slice(0, 5).map((movie, index) => (
        <Arc key={movie.key} radius={92 - index * 14} width={9} share={(movie.rating || movie.voteAverage || 5) / 10} color={index ? theme.fg : theme.accent} opacity={index ? 0.1 : 0.28} />
      ))}
    </Canvas>
  );
}

/** Un peldaño por episodio; sin maratón, la parte del día que pasaste viendo. */
function BingeFigure({ recap, theme }) {
  if (!recap.binge) {
    return (
      <Canvas className="-right-[45cqw] top-[20cqh] aspect-square w-[140cqw]">
        <Arc radius={78} width={34} share={1} color={theme.fg} opacity={0.08} />
        <Arc radius={78} width={34} share={recap.calendar.busiestDay.minutes / MINUTES_PER_DAY} color={theme.accent} opacity={0.35} />
      </Canvas>
    );
  }
  return (
    <Canvas viewBox="0 0 100 150" preserveAspectRatio="none" className="inset-x-0 bottom-0 h-[86cqh]">
      {episodeSteps(recap.binge.episodes, { width: 100, height: 150 }).map((step, index, all) => (
        <rect key={index} {...step} width={step.width * 0.9} fill={theme.accent} fillOpacity={0.08 + (0.24 * (index + 1)) / all.length} />
      ))}
    </Canvas>
  );
}

const STAR = Array.from({ length: 10 }, (_, index) => polar(100, 104, index % 2 ? 44 : 100, index / 10).join(",")).join(" ");

/** Una estrella llena hasta tu nota media. */
function RatingsFigure({ recap, theme }) {
  const level = 200 * (1 - Math.min(10, recap.ratings.average || 0) / 10);
  return (
    <Canvas className="-right-[40cqw] top-[24cqh] aspect-square w-[145cqw] rotate-[-8deg]">
      <clipPath id="recap-star">
        <polygon points={STAR} />
      </clipPath>
      <polygon points={STAR} fill={theme.fg} fillOpacity="0.08" />
      <rect x="0" y={level} width="200" height={200 - level} fill={theme.accent} fillOpacity="0.24" clipPath="url(#recap-star)" />
    </Canvas>
  );
}

/** Las décadas como anillos de un tronco: dentro la más antigua. */
function ErasFigure({ recap, theme }) {
  const decades = [...recap.eras.decades].sort((a, b) => a.decade - b.decade);
  const rings = treeRings(decades.map((decade) => decade.count), { inner: 10, outer: 98 });
  return (
    <Canvas className="-right-[62cqw] top-[16cqh] aspect-square w-[165cqw]">
      {rings.map((ring, index) => {
        const top = decades[index].decade === recap.eras.topDecade.decade;
        return <circle key={decades[index].decade} cx="100" cy="100" r={ring.radius} fill="none" stroke={top ? theme.accent : theme.fg} strokeOpacity={top ? 0.24 : index % 2 ? 0.07 : 0.13} strokeWidth={Math.max(0.6, ring.width - 1)} />;
      })}
    </Canvas>
  );
}

/** Un globo con una marca por país, del tamaño de sus títulos. */
function WorldFigure({ recap, theme }) {
  const countries = recap.world.countries.slice(0, 12);
  const sizes = discRadii(countries.map((country) => country.titles), 11);
  return (
    <Canvas className="-right-[48cqw] top-[20cqh] aspect-square w-[150cqw]">
      <g fill="none" stroke={theme.fg} strokeOpacity="0.2" strokeWidth="0.8">
        <circle cx="100" cy="100" r="90" />
        {[30, 62].map((rx) => <ellipse key={rx} cx="100" cy="100" rx={rx} ry="90" />)}
        <path d="M 100 10 V 190 M 10 100 H 190 M 24 53 H 176 M 24 147 H 176" />
      </g>
      {countries.map((country, index) => {
        // Ángulo áureo: reparte las marcas por el disco sin que se pisen.
        const [x, y] = polar(100, 100, 80 * Math.sqrt((index + 0.5) / countries.length), index * 0.381966);
        return <circle key={country.code} cx={x} cy={y} r={Math.max(1.5, sizes[index])} fill={index ? theme.accent2 : theme.accent} fillOpacity="0.35" />;
      })}
    </Canvas>
  );
}

/** Tu reparto en órbita: cada persona, un disco según los títulos que compartís. */
function PeopleFigure({ recap, theme }) {
  const { actors = [], directors = [] } = recap.people;
  const [star, ...rest] = (actors.length ? actors : directors).slice(0, 8);
  if (!star) return null;
  const [starRadius, ...radii] = discRadii([star, ...rest].map((person) => person.titles), 34);
  return (
    <Canvas className="-right-[44cqw] top-[18cqh] aspect-square w-[150cqw]">
      <circle cx="100" cy="100" r="76" fill="none" stroke={theme.fg} strokeOpacity="0.18" strokeWidth="0.8" />
      <circle cx="100" cy="100" r={starRadius} fill={theme.accent} fillOpacity="0.26" />
      {rest.map((person, index) => {
        const [x, y] = polar(100, 100, 76, index / rest.length);
        return (
          <g key={person.id}>
            <line x1="100" y1="100" x2={x} y2={y} stroke={theme.fg} strokeOpacity="0.14" strokeWidth="0.8" />
            <circle cx={x} cy={y} r={radii[index] * 0.7} fill={theme.accent2} fillOpacity="0.26" />
          </g>
        );
      })}
    </Canvas>
  );
}

function PersonaFigure({ theme }) {
  return (
    <div className="absolute inset-0">
      <div className={`absolute left-1/2 top-[30%] h-[120cqw] w-[120cqw] -translate-x-1/2 -translate-y-1/2 ${styles.aura}`}>
        <div className="h-full w-full rounded-full" style={{ background: `conic-gradient(from 0deg, ${theme.accent}, ${theme.accent2}, #ff6b1a, ${theme.accent})`, filter: "blur(40px)", opacity: 0.85 }} />
      </div>
    </div>
  );
}

/** Figura de fondo de cada pantalla. Las que no salen aquí llevan su gráfico delante. */
export const SLIDE_FIGURES = {
  intro: IntroFigure,
  minutes: MinutesFigure,
  split: SplitFigure,
  bookends: BookendsFigure,
  genres: GenresFigure,
  topShow: ({ recap }) => <TitleFigure card={recap.shows.top[0]} />,
  topShows: TopShowsFigure,
  topMovie: ({ recap }) => <TitleFigure card={recap.movies.top[0]} />,
  topMovies: TopMoviesFigure,
  binge: BingeFigure,
  ratings: RatingsFigure,
  eras: ErasFigure,
  world: WorldFigure,
  people: PeopleFigure,
  persona: PersonaFigure,
};

// Las que son una imagen a sangre del marco; el resto se sale por los lados.
export const FRAMED_FIGURES = new Set(["intro", "topShow", "topMovie"]);
