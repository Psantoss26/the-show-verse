// /src/app/page.jsx
import MainDashboardClient from "@/components/dashboard/MainDashboardClient";
import { loadHomeData } from "@/lib/dashboard/homeData";
import { resolveContentLanguage } from "@/lib/language/contentLanguage";

export const dynamic = "force-static";
export const revalidate = 3600; // 1 hora — reduce cold starts en Vercel
export const maxDuration = 60; // Vercel Pro = 60s; Hobby = 10s (máximo posible)

export const metadata = {
  title: "Inicio",
};

// Siempre en español: con el inglés elegido, el proxy sirve /i18n/en.
export default async function HomePage() {
  return <MainDashboardClient {...await loadHomeData(resolveContentLanguage({ lang: "es" }))} />;
}
