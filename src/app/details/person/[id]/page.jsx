import { notFound } from "next/navigation";
import { headers } from "next/headers";
import ActorDetails from "@/components/person/ActorDetails";
import { getActorDetailsFull, getActorKnownFor } from "@/lib/api/tmdb";
import { buildActorCollageTitles } from "@/lib/actor/collageTitles";
import { withinBudget, withinBudgetAfter } from "@/lib/details/withinBudget";
import { getActorCollagePosters } from "@/lib/tmdb/actorCollagePosters";
import { LanguageProvider } from "@/lib/language/LanguageProvider";
import { loadMessages, readRequestLanguage } from "@/lib/language/language.server";

// Lo que la página espera, tras tener los datos de la persona, por los vistos
// y por la búsqueda de respaldo de «conocido por». El cliente pide ambos al
// montar, así que llegar tarde solo los retrasa a ellos, no a la página.
const EXTRAS_BUDGET_MS = 150;

async function getInitialWatchedCredits(personId) {
  const requestHeaders = await headers();
  const cookie = requestHeaders.get("cookie");
  const protocol = (requestHeaders.get("x-forwarded-proto") || "http")
    .split(",")[0]
    .trim();
  const host = (
    requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || ""
  )
    .split(",")[0]
    .trim();

  if (!personId || !cookie || !host) return [];

  try {
    const response = await fetch(
      `${protocol}://${host}/api/trakt/person/${encodeURIComponent(personId)}/watched`,
      {
        headers: { cookie },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload?.items) ? payload.items : [];
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const { tmdb: language } = await readRequestLanguage();
  const actorDetails = await getActorDetailsFull(id, { language }).catch(() => null);

  return {
    title: actorDetails?.name || "Actor",
  };
}

export default async function ActorDetailsPage({ params }) {
  const { id } = await params;
  // Start the personalized request alongside TMDb rather than after it.
  const watchedCreditsPromise = getInitialWatchedCredits(id);
  const language = await readRequestLanguage();
  const actorDetailsPromise = getActorDetailsFull(id, { language: language.tmdb });
  const [actorDetails, messages, directKnownFor] = await Promise.all([
    actorDetailsPromise,
    loadMessages(language.lang),
    // Sin nombre no hace la búsqueda de respaldo: va en paralelo.
    withinBudgetAfter(
      actorDetailsPromise,
      getActorKnownFor(id, null, { language: language.tmdb }),
      EXTRAS_BUDGET_MS,
      [],
    ),
  ]);

  if (!actorDetails) notFound();

  const [knownFor, initialWatchedCredits] = await Promise.all([
    directKnownFor.length > 0
      ? directKnownFor
      : withinBudget(
          getActorKnownFor(id, actorDetails.name, { language: language.tmdb }),
          EXTRAS_BUDGET_MS,
          [],
        ),
    withinBudget(watchedCreditsPromise, EXTRAS_BUDGET_MS, []),
  ]);
  const actorMovies = actorDetails?.combined_credits?.cast || [];
  // Fondo de mosaico: SIN esperarlo. La promesa viaja al cliente por el
  // stream de la página y el fondo la lee con `use()` en su Suspense.
  const collagePosters = getActorCollagePosters(
    buildActorCollageTitles({
      knownFor,
      credits: [
        ...(actorDetails?.combined_credits?.cast || []),
        ...(actorDetails?.combined_credits?.crew || []),
      ],
    }),
  ).catch(() => null);

  return (
    <LanguageProvider {...language} messages={messages}>
      <ActorDetails
        actorDetails={actorDetails}
        actorMovies={actorMovies}
        initialKnownFor={knownFor}
        initialWatchedCredits={initialWatchedCredits}
        collagePosters={collagePosters}
      />
    </LanguageProvider>
  );
}
