import { notFound } from "next/navigation";
import RecapClient from "@/components/recap/RecapClient";
import { tr } from "@/lib/language/activeLanguage";

function parseYear(value) {
  const year = Number(value);
  return /^\d{4}$/.test(String(value)) && year >= 1990 && year <= 2100 ? year : null;
}

export async function generateMetadata({ params }) {
  const { year } = await params;
  const parsed = parseYear(year);
  if (!parsed) return {};
  return {
    title: tr("Tu {parsed} en The Show Verse", { parsed }),
    description: tr("Tu resumen de {parsed}: lo que viste, tus series y películas del año y tu perfil de espectador.", { parsed }),
  };
}

export default async function RecapYearPage({ params }) {
  const { year } = await params;
  const parsed = parseYear(year);
  if (!parsed) notFound();
  return <RecapClient year={parsed} />;
}
