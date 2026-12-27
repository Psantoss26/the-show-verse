import { notFound } from "next/navigation";
import { headers } from "next/headers";
import ActorDetails from "@/components/person/ActorDetails";
import { getActorDetailsFull, getActorKnownFor } from "@/lib/api/tmdb";
import { buildActorCollageTitles } from "@/lib/actor/collageTitles";
import { getActorCollagePosters } from "@/lib/tmdb/actorCollagePosters";
import { LanguageProvider } from "@/lib/language/LanguageProvider";
import { loadMessages, readRequestLanguage } from "@/lib/language/language.server";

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
  const [actorDetails, messages] = await Promise.all([
    getActorDetailsFull(id, { language: language.tmdb }),
    loadMessages(language.lang),
  ]);

  if (!actorDetails) notFound();

  const [knownFor, initialWatchedCredits] = await Promise.all([
    getActorKnownFor(id, actorDetails.name, { language: language.tmdb }).catch(() => []),
    watchedCreditsPromise,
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
