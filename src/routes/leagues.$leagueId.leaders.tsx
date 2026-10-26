/**
 * /leagues/$leagueId/leaders: the full season leaders (spec 024 US4, T033). Every ranked player on each
 * board, with equal-rank ties. Reached from the "View all" links on the league's scorers tab. Shows the
 * newest season of the league; the Scorers tab shows the season the visitor has selected.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LeaderBoards } from "@/components/leagues/LeaderBoards";

export const Route = createFileRoute("/leagues/$leagueId/leaders")({
  component: LeadersRoute,
});

function LeadersRoute() {
  const { leagueId } = Route.useParams();
  return <LeadersPage leagueId={leagueId} />;
}

export function LeadersPage({ leagueId }: { leagueId: string }) {
  const season = useQuery({
    queryKey: ["league-leaders-season", leagueId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("league_seasons")
        .select("id")
        .eq("league_id", leagueId)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data?.[0]?.id as string | undefined) ?? null;
    },
  });

  return (
    <main className="mx-auto w-full max-w-2xl space-y-5 px-4 py-6">
      <Link
        to="/leagues/$leagueId"
        params={{ leagueId }}
        className="inline-flex min-h-[44px] items-center text-sm text-primary underline-offset-4 hover:underline"
      >
        Back to the league
      </Link>
      <h1 className="text-xl font-semibold text-foreground">Season leaders</h1>
      {season.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      )}
      {season.isError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100"
        >
          Leaders could not load. Try again in a moment.
        </div>
      )}
      {season.isSuccess && season.data === null && (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          This league has no season yet.
        </div>
      )}
      {season.isSuccess && season.data && (
        <LeaderBoards leagueId={leagueId} seasonId={season.data} mode="all" />
      )}
    </main>
  );
}
