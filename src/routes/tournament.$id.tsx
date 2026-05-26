/**
 * /tournament/$id — public, crawlable tournament landing.
 *
 * Renders only when tournaments.is_public = true. Otherwise we redirect
 * to the in-app /tournaments/$tournamentId surface so the tournament
 * remains private to its members.
 */
import { createFileRoute, redirect, notFound } from "@tanstack/react-router";
import { PublicTournamentPage } from "@/components/seo/PublicTournamentPage";
import { buildTournamentSeoHead } from "@/lib/seo-public-meta";
import { getPublicTournament } from "@/lib/seo-public.functions";
import { APP_BRAND } from "@/lib/routes";

export const Route = createFileRoute("/tournament/$id")({
  loader: async ({ params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw notFound();
    const data = await getPublicTournament({ data: { id: params.id } });
    if (!data) {
      throw redirect({ to: "/tournaments/$tournamentId", params: { tournamentId: params.id } });
    }
    return data;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: `Tournament — ${APP_BRAND}` }] };
    const { tournament, club } = loaderData;
    return buildTournamentSeoHead({
      id: tournament.id,
      name: tournament.name,
      description: tournament.description,
      city: tournament.city,
      startsAt: tournament.starts_at,
      endsAt: tournament.ends_at,
      banner: tournament.banner_url,
      feeCents: tournament.fee_cents ?? 0,
      clubName: club?.name ?? null,
    });
  },
  component: TournamentRoute,
});

function TournamentRoute() {
  const { tournament, club } = Route.useLoaderData();
  return <PublicTournamentPage tournament={tournament} club={club} />;
}
