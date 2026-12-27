// /src/app/series/page.jsx
import SeriesPageClient from "./SeriesPageClient";
import { loadSeriesData } from "@/lib/dashboard/seriesData";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";

export const revalidate = 1800; // 30 minutos
// Margen para que la carga + streaming de datos diferidos termine en Vercel.
export const maxDuration = 30;

export const metadata = {
  title: "Series",
};

// Siempre en español: con el inglés elegido, el proxy sirve /i18n/en/series.
export default async function SeriesPage() {
  return <SeriesPageClient {...await loadSeriesData(resolveContentLanguage({ lang: "es" }))} />;
}
