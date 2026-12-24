import FollowListClient from "../FollowListClient";
import { loadInitialFollowList } from "../loadFollowList.server";
import { tr } from "@/lib/language/activeLanguage";

export async function generateMetadata({ params }) {
  const { username } = await params;
  return { title: tr("@{username} sigue a", { username }) };
}

export default async function FollowingPage({ params }) {
  const { username } = await params;
  // Lista ya en el RSC: la página abre completa, sin icono de carga.
  const initialData = await loadInitialFollowList(username, "following");
  return (
    <FollowListClient
      username={username}
      relation="following"
      initialData={initialData}
    />
  );
}
