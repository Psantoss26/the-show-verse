// /src/app/movies/page.jsx
import MoviesPageClient from "./MoviesPageClient";
import { loadMoviesData } from "@/lib/dashboard/moviesData";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";

export const revalidate = 1800; // 30 minutos
// Margen para que la carga + streaming de datos diferidos termine en Vercel.
export const maxDuration = 30;

export const metadata = {
  title: "Películas",
};

// Siempre en español: con el inglés elegido, el proxy sirve /i18n/en/movies.
export default async function MoviesPage() {
  return <MoviesPageClient {...await loadMoviesData(resolveContentLanguage({ lang: "es" }))} />;
}
