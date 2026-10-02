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
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { APP_BRAND } from "@/lib/routes";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";

export const Route = createFileRoute("/tournament/$id")({
  loader: async ({ params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw notFound();
    // Timeout → null → the existing redirect to the client-rendered in-app page.
    const data = await withDeadline(
      getPublicTournament({ data: { id: params.id } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "tournament.$id public-tournament",
    );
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
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      source="route:tournament.$id"
      error={error}
      reset={reset}
      title="Tournament not found"
      description="We couldn't load this tournament right now."
      primary={{ kind: "link", to: "/tournaments", label: "Browse tournaments" }}
      secondary={{ kind: "retry", label: "Retry" }}
    />
  ),
  notFoundComponent: () => (
    <RouteErrorFallback
      source="route:tournament.$id:notfound"
      error={new Error("tournament not found")}
      reset={() => {}}
      title="Tournament not found"
      primary={{ kind: "link", to: "/tournaments", label: "Browse tournaments" }}
    />
  ),
});

function TournamentRoute() {
  const { tournament, club } = Route.useLoaderData();
  return <PublicTournamentPage tournament={tournament} club={club} />;
}
