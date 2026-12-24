import { tr } from "@/lib/language/activeLanguage";

export async function generateMetadata({ params }) {
  const { username } = await params;
  return {
    title: `@${username}`,
    description: tr("Perfil de @{username} en The Show Verse.", { username }),
  };
}

export default function UserProfilePage() {
  // El contenido visible lo mantiene el layout persistente de usuario.
  return null;
}
