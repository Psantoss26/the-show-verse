import { notFound, permanentRedirect } from "next/navigation";
import { PROFILE_SECTION_IDS } from "@/app/u/[username]/profileRoutes";
import { tr } from "@/lib/language/activeLanguage";

export async function generateMetadata({ params }) {
  const { section } = await params;
  if (!PROFILE_SECTION_IDS.has(section)) return {};
  return {
    title: tr("{section} · Perfil", { section }),
    description: tr("Sección {section} de tu perfil en The Show Verse.", { section }),
  };
}

export default async function ProfileSectionPage({ params }) {
  const { section } = await params;
  // Ruta antigua de la vista neuronal: los enlaces guardados siguen funcionando.
  if (section === "neural") permanentRedirect("/profile/neuronal");
  if (!PROFILE_SECTION_IDS.has(section)) notFound();

  // El layout persistente conserva el perfil y sustituye únicamente la
  // sección activa mediante useSelectedLayoutSegment().
  return null;
}
