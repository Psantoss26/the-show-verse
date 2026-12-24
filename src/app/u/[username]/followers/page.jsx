import FollowListClient from "../FollowListClient";
import { loadInitialFollowList } from "../loadFollowList.server";
import { tr } from "@/lib/language/activeLanguage";

export async function generateMetadata({ params }) {
  const { username } = await params;
  return { title: tr("Seguidores de @{username}", { username }) };
}

export default async function FollowersPage({ params }) {
  const { username } = await params;
  // Lista ya en el RSC: la página abre completa, sin icono de carga.
  const initialData = await loadInitialFollowList(username, "followers");
  return (
    <FollowListClient
      username={username}
      relation="followers"
      initialData={initialData}
    />
  );
}
