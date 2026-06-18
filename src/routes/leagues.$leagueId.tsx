import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";

export const Route = createFileRoute("/leagues/$leagueId")({
  head: () => ({ meta: [{ title: "League — ILWIR" }] }),
  component: LeagueDetail,
});

function LeagueDetail() {
  const { leagueId } = Route.useParams();

  const { data, isLoading } = useQuery({
    queryKey: ["league", leagueId],
    queryFn: async () => {
      const [{ data: league }, { data: seasons }] = await Promise.all([
        supabase
          .from("leagues")
          .select("id, name, sport, city, status, description")
          .eq("id", leagueId)
          .single(),
        supabase
          .from("league_seasons")
          .select("id, name, status, entry_fee_cents, currency, max_teams, starts_at")
          .eq("league_id", leagueId)
          .order("created_at", { ascending: false }),
      ]);
      return { league, seasons: seasons ?? [] };
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (!data?.league) {
    return <div className="p-8 text-center text-muted-foreground">League not found.</div>;
  }

  const { league, seasons } = data;

  return (
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6">
        <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">League</p>
        <h1 className="text-2xl font-bold">{league.name}</h1>
        <div className="text-xs text-muted-foreground mt-1">
          {league.sport}
          {league.city ? ` · ${league.city}` : ""}
        </div>
        {league.description && (
          <p className="mt-3 text-sm text-muted-foreground">{league.description}</p>
        )}
      </div>

      <div className="px-4 mt-6 space-y-3">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Seasons</div>
        {seasons.length === 0 && (
          <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
            No seasons yet.
          </div>
        )}
        {seasons.map((s) => {
          const free = !s.entry_fee_cents;
          return (
            <div key={s.id} className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold">{s.name}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Max {s.max_teams} teams
                  </div>
                </div>
                <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded-full border border-border text-muted-foreground">
                  {s.status}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-lg font-semibold tabular-nums">
                    {free ? "Free" : `RM ${(s.entry_fee_cents / 100).toFixed(2)}`}
                  </div>
                  {!free && (
                    <div className="mt-1">
                      <MemberFeeDiscount feeCents={s.entry_fee_cents} />
                    </div>
                  )}
                </div>
                {s.status === "open" && (
                  <Link
                    to="/leagues/$leagueId/register/$seasonId"
                    params={{ leagueId, seasonId: s.id }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
                  >
                    <Trophy className="size-4" /> Register
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
