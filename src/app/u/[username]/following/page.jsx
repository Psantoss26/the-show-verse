import FollowListClient from "../FollowListClient";
import { loadInitialFollowList } from "../loadFollowList.server";

export async function generateMetadata({ params }) {
  const { username } = await params;
  return { title: `@${username} sigue a` };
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
