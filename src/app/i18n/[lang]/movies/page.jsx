// /movies en inglés. Ruta interna: el proxy la sirve en /movies según la cookie
// de idioma (ver languageRewritePath), así sigue siendo estática.
import MoviesPageClient from "@/app/movies/MoviesPageClient";
import { loadMoviesData } from "@/lib/dashboard/moviesData";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";
import { loadMessages } from "@/lib/language/language.server";
import { LanguageProvider } from "@/lib/language/LanguageProvider";

export const dynamicParams = false;
export const revalidate = 1800;
export const maxDuration = 30;

export const metadata = {
  title: "Movies",
  alternates: { canonical: "/movies" },
};

export function generateStaticParams() {
  return [{ lang: "en" }];
}

export default async function TranslatedMoviesPage({ params }) {
  const { lang } = await params;
  const language = resolveContentLanguage({ lang });
  const [data, messages] = await Promise.all([loadMoviesData(language), loadMessages(lang)]);

  return (
    <LanguageProvider {...language} messages={messages}>
      <MoviesPageClient {...data} />
    </LanguageProvider>
  );
}
