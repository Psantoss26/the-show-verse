// Inicio en inglés. Ruta interna: el proxy la sirve en / según la cookie de
// idioma (ver languageRewritePath), así sigue siendo estática.
import MainDashboardClient from "@/components/dashboard/MainDashboardClient";
import { loadHomeData } from "@/lib/dashboard/homeData";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";
import { loadMessages } from "@/lib/language/language.server";
import { LanguageProvider } from "@/lib/language/LanguageProvider";

export const dynamic = "force-static";
export const dynamicParams = false;
export const revalidate = 3600;
export const maxDuration = 60;

export const metadata = {
  title: "Home",
  alternates: { canonical: "/" },
};

export function generateStaticParams() {
  return [{ lang: "en" }];
}

export default async function TranslatedHomePage({ params }) {
  const { lang } = await params;
  const language = resolveContentLanguage({ lang });
  const [data, messages] = await Promise.all([loadHomeData(language), loadMessages(lang)]);

  return (
    <LanguageProvider {...language} messages={messages}>
      <MainDashboardClient {...data} />
    </LanguageProvider>
  );
}
