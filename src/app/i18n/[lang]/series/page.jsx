// /series en inglés. Ruta interna: el proxy la sirve en /series según la cookie
// de idioma (ver languageRewritePath), así sigue siendo estática.
import SeriesPageClient from "@/app/series/SeriesPageClient";
import { loadSeriesData } from "@/lib/dashboard/seriesData";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";
import { loadMessages } from "@/lib/language/language.server";
import { LanguageProvider } from "@/lib/language/LanguageProvider";

export const dynamicParams = false;
export const revalidate = 1800;
export const maxDuration = 30;

export const metadata = {
  title: "Series",
  alternates: { canonical: "/series" },
};

export function generateStaticParams() {
  return [{ lang: "en" }];
}

export default async function TranslatedSeriesPage({ params }) {
  const { lang } = await params;
  const language = resolveContentLanguage({ lang });
  const [data, messages] = await Promise.all([loadSeriesData(language), loadMessages(lang)]);

  return (
    <LanguageProvider {...language} messages={messages}>
      <SeriesPageClient {...data} />
    </LanguageProvider>
  );
}
