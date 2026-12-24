"use client";

// Recharts-based charts for the Profile page, isolated in their own module so
// recharts (~heavy) is code-split out of the initial Profile bundle and only
// downloaded when the overview/patterns charts actually render. Each export is a
// self-contained chart that mirrors the markup previously inlined in StatsClient.

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
} from "recharts";
import { COLORS, CHART_THEME } from "./chartConstants";
import { translateGenreName } from "@/lib/dashboard/media";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

function CustomTooltip({ active, payload, label, formatter }) {
  if (active && payload && payload.length) {
    const title = label || (payload[0] && payload[0].name);
    return (
      <div className="bg-zinc-950/90 border border-white/10 rounded-xl p-3 shadow-xl backdrop-blur-md z-50">
        <p className="font-bold text-white mb-2 text-sm">{title}</p>
        <div className="space-y-1">
          {payload.map((p, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-4 text-xs"
            >
              <span
                className="flex items-center gap-2"
                style={{ color: p.color }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                {p.name}
              </span>
              <span className="font-mono font-bold text-zinc-300">
                {formatter ? formatter(p.value) : p.value.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
}

// Medidas del ChartFrame, compartidas con los ResponsiveContainer de dentro para
// que arranquen ya con el tamaño real (ver FrameResponsiveContainer).
const FrameSizeContext = createContext(null);

function ChartFrame({ className = "h-[300px]", children }) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    let observer = null;
    // Latch de UNA SOLA VÍA: en cuanto el contenedor tiene tamaño guardamos sus
    // MEDIDAS y DEJAMOS de observar. Antes se hacía setReady(width>0 && height>0)
    // en CADA callback del ResizeObserver, con lo que `ready` podía alternar
    // true↔false durante la transición de vistas (AnimatePresence) y
    // realimentarse con el ResizeObserver interno de Recharts → "Maximum update
    // depth exceeded".
    const check = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
        if (observer) observer.disconnect();
      }
    };

    check();
    observer = new ResizeObserver(check);
    observer.observe(node);

    return () => {
      if (observer) observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`${className} min-w-0 w-full outline-none focus:outline-none focus:ring-0 select-none [-webkit-tap-highlight-color:transparent] [&_*]:outline-none [&_*]:focus:outline-none [&_*]:focus:ring-0 [&_*]:[-webkit-tap-highlight-color:transparent]`}
    >
      {size ? (
        <FrameSizeContext.Provider value={size}>
          {children}
        </FrameSizeContext.Provider>
      ) : null}
    </div>
  );
}

// ResponsiveContainer que ARRANCA con las medidas reales del ChartFrame
// (`initialDimension`). Sin esto, su primer render interno usa (-1,-1) hasta que
// mide su propio ResizeObserver, y Recharts avisa en consola con
// "The width(-1) and height(-1) of chart should be greater than 0".
function FrameResponsiveContainer({ children, ...props }) {
  const size = useContext(FrameSizeContext);
  return (
    <ResponsiveContainer
      width="100%"
      height="100%"
      minWidth={0}
      initialDimension={size || undefined}
      style={{ outline: "none", boxShadow: "none", WebkitTapHighlightColor: "transparent" }}
      {...props}
    >
      {children}
    </ResponsiveContainer>
  );
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

// Los nombres largos no caben en el eje del radar, así que se abrevian. OJO:
// aquí solo se acorta, NO se traduce — al gráfico le llegan los géneros ya en
// español (ver `translateGenreName`). Antes esta tabla mezclaba las dos cosas y
// tenía entradas inglés→inglés ("Action & Adventure" → "Action/Adv."), que era
// justo lo que dejaba dos etiquetas del radar sin traducir.
const GENRE_TICK_ABBR = {
  get "ciencia ficción"() { return tr("C. Ficción"); },
  get "ciencia ficción y fantasía"() { return tr("C. Ficc/Fant"); },
  get "acción y aventura"() { return tr("Acción/Aven."); },
  get "guerra y política"() { return tr("Guerra/Pol."); },
  get "película de tv"() { return tr("Peli TV"); },
  get "tv movie"() { return tr("Peli TV"); },
  get documental() { return tr("Docu"); },
};

function formatGenreTick(value) {
  if (!value) return "";
  return GENRE_TICK_ABBR[String(value).trim().toLowerCase()] || value;
}

export function MonthlyActivityChart({ data }) {
  return (
    <ChartFrame>
      <FrameResponsiveContainer>
        <AreaChart
          data={data}
          margin={{ top: 10, right: 5, left: -28, bottom: 0 }}
        >
          <defs>
            <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={COLORS.indigo} stopOpacity={0.3} />
              <stop offset="95%" stopColor={COLORS.indigo} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={CHART_THEME.grid}
          />
          <XAxis
            dataKey="label"
            stroke={CHART_THEME.text}
            tick={{ fill: CHART_THEME.text, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            dy={10}
          />
          <YAxis
            stroke={CHART_THEME.text}
            tick={{ fill: CHART_THEME.text, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ stroke: "rgba(255,255,255,0.1)", strokeWidth: 2 }}
          />
          <Area
            type="monotone"
            dataKey="total"
            name="Total"
            stroke={COLORS.indigo}
            strokeWidth={3}
            fillOpacity={1}
            fill="url(#colorTotal)"
            animationDuration={1500}
          />
        </AreaChart>
      </FrameResponsiveContainer>
    </ChartFrame>
  );
}

export function TimeDistributionChart({ data, formattedTotalTime = "" }) {
  const parts = String(formattedTotalTime).split(" ");
  return (
    <ChartFrame className="relative h-[250px]">
      <FrameResponsiveContainer>
        <PieChart>
          <Pie
            data={data}
            innerRadius={60}
            outerRadius={80}
            paddingAngle={5}
            dataKey="value"
          >
            {(data || []).map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={entry.color}
                stroke="rgba(0,0,0,0)"
              />
            ))}
          </Pie>
          <Tooltip
            content={<CustomTooltip formatter={formatMinutes} />}
            wrapperStyle={{ zIndex: 1000 }}
          />
          <Legend verticalAlign="bottom" height={36} iconType="circle" />
        </PieChart>
      </FrameResponsiveContainer>
      {/* Center Text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-8">
        <span className="text-3xl font-black text-white">{parts[0]}</span>
        <span className="text-sm font-bold text-zinc-500 uppercase tracking-widest">
          {parts[1]}
        </span>
      </div>
    </ChartFrame>
  );
}

export function HourOfDayChart({ data }) {
  return (
    <ChartFrame>
      <FrameResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={CHART_THEME.grid}
          />
          <XAxis
            dataKey="name"
            stroke={CHART_THEME.text}
            tick={{ fontSize: 10 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ fill: "rgba(255,255,255,0.05)" }}
          />
          <Bar dataKey="value" fill={COLORS.pink} radius={[4, 4, 0, 0]} />
        </BarChart>
      </FrameResponsiveContainer>
    </ChartFrame>
  );
}

export function DayOfWeekChart({ data }) {
  return (
    <ChartFrame>
      <FrameResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={CHART_THEME.grid}
          />
          <XAxis
            dataKey="name"
            stroke={CHART_THEME.text}
            tick={{ fontSize: 10 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ fill: "rgba(255,255,255,0.05)" }}
          />
          <Bar dataKey="value" fill={COLORS.cyan} radius={[4, 4, 0, 0]} />
        </BarChart>
      </FrameResponsiveContainer>
    </ChartFrame>
  );
}

export function GenreRadarChart({ data, isMobile = false }) {
  const { t } = useLanguage();
  // La traducción se aplica al DATO, no al tick: `tickFormatter` solo afecta al
  // eje, y el tooltip usa el `name` crudo. Haciéndolo aquí, ambos coinciden.
  const localizedData = useMemo(
    () =>
      (Array.isArray(data) ? data : []).map((entry) => ({
        ...entry,
        name: translateGenreName(entry?.name),
      })),
    [data, t],
  );

  return (
    <ChartFrame>
      <FrameResponsiveContainer>
        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={localizedData}>
          <PolarGrid stroke={CHART_THEME.grid} />
          <PolarAngleAxis
            dataKey="name"
            tickFormatter={formatGenreTick}
            tick={{
              fill: CHART_THEME.text,
              fontSize: isMobile ? 11 : 14,
              fontWeight: 500,
            }}
          />
          <PolarRadiusAxis
            angle={30}
            domain={[0, "auto"]}
            tick={false}
            axisLine={false}
          />
          <Radar
            name={t("Géneros")}
            dataKey="value"
            stroke={COLORS.lime}
            fill={COLORS.lime}
            fillOpacity={0.4}
          />
          <Tooltip content={<CustomTooltip />} />
        </RadarChart>
      </FrameResponsiveContainer>
    </ChartFrame>
  );
}

// Misma escala semántica que las celdas de valoración de episodios: cada
// intervalo de nota conserva su color también en el resumen del perfil.
function ratingBarColor(value) {
  const rating = Number(value);
  if (!Number.isFinite(rating)) return COLORS.slate;
  if (rating >= 9.7) return "#26a8ea";
  if (rating >= 9) return "#0b6f3d";
  if (rating >= 8) return "#24b260";
  if (rating >= 7) return "#f2d43b";
  if (rating >= 6) return "#f39b16";
  if (rating >= 5) return "#f04444";
  return "#8b22d6";
}

export function RatingsBarChart({ data }) {
  const { t } = useLanguage();
  return (
    <ChartFrame>
      <FrameResponsiveContainer>
        <BarChart
          data={data}
          barSize={20}
          margin={{ top: 10, right: 0, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={CHART_THEME.grid}
          />
          <XAxis
            dataKey="name"
            stroke={CHART_THEME.text}
            tick={{ fill: CHART_THEME.text, fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ fill: "rgba(255,255,255,0.05)" }}
          />
          <Bar dataKey="value" name={t("Votos")} radius={[4, 4, 0, 0]}>
            {(data || []).map((entry, index) => {
              return (
                <Cell
                  key={`cell-${index}`}
                  fill={ratingBarColor(entry.name)}
                />
              );
            })}
          </Bar>
        </BarChart>
      </FrameResponsiveContainer>
    </ChartFrame>
  );
}
