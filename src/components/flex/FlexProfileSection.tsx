/**
 * FlexProfileSection — public flex stats for a player on /u/$handle.
 * Lists active seasons + ratings; renders a rating history line for Pro+
 * viewers (free viewers see a teaser + upgrade nudge). Public identity and
 * ratings come through a narrow server projection; private tables stay closed.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useMembership } from "@/hooks/use-membership";
import {
  getPublicFlexPlayers,
  getPublicFlexRatingHistory,
  getPublicFlexRatingHistoryCount,
} from "@/lib/public-flex-players";
import {
  flexProfileQueryKey,
  formatBoundedMatchCount,
  resolveFlexRatingAccess,
} from "@/lib/flex-rating-history";

type FlexPlayerRow = {
  id: string;
  season_id: string;
  rating: number | null;
  rating_deviation: number | null;
  status: string | null;
  division_id: string | null;
};

export function FlexProfileSection({ userId }: { userId: string }) {
  const fetchPublicFlexPlayers = useServerFn(getPublicFlexPlayers);
  const fetchPublicFlexRatingHistory = useServerFn(getPublicFlexRatingHistory);
  const fetchPublicFlexRatingHistoryCount = useServerFn(getPublicFlexRatingHistoryCount);
  const membership = useMembership();
  const ratingAccess = resolveFlexRatingAccess({
    hasViewer: membership.hasUser,
    isResolved: membership.isResolved,
    isError: membership.isError,
    isLoading: membership.isLoading,
    isReady: membership.isReady,
    tier: membership.tier,
  });

  const { data, isLoading } = useQuery({
    // Membership state is part of the key so unknown -> Free/Pro/Elite
    // refetches the correct public payload after auth settles.
    queryKey: flexProfileQueryKey(userId, ratingAccess.state),
    queryFn: async () => {
      const players = await fetchPublicFlexPlayers({ data: { userId } });
      const list = [...players].sort(
        (a, b) => Date.parse(b.joined_at) - Date.parse(a.joined_at),
      ) as FlexPlayerRow[];
      if (list.length === 0)
        return {
          players: [],
          seasons: [],
          leagues: [],
          divisions: [],
          history: [],
          historyCount: 0,
          historyCountCapped: false,
        };

      const seasonIds = list.map((p) => p.season_id);
      const divisionIds = list.map((p) => p.division_id).filter(Boolean) as string[];
      const [{ data: seasons }, { data: divisions }, historyCount, history] = await Promise.all([
        supabase.from("league_seasons").select("id, name, league_id, status").in("id", seasonIds),
        divisionIds.length
          ? supabase.from("league_divisions").select("id, code, name").in("id", divisionIds)
          : Promise.resolve({ data: [] as any[] }),
        fetchPublicFlexRatingHistoryCount({ data: { userId } }),
        ratingAccess.canViewHistory
          ? fetchPublicFlexRatingHistory({ data: { userId } })
          : Promise.resolve([]),
      ]);
      const leagueIds = Array.from(new Set((seasons ?? []).map((s: any) => s.league_id)));
      const { data: leagues } = leagueIds.length
        ? await supabase.from("leagues").select("id, name, sport, format").in("id", leagueIds)
        : { data: [] as any[] };
      return {
        players: list,
        seasons: (seasons ?? []) as any[],
        leagues: (leagues ?? []) as any[],
        divisions: (divisions ?? []) as any[],
        history: (history ?? []) as Array<{
          rating_after: number;
          computed_at: string;
          season_id: string;
        }>,
        historyCount: historyCount.count,
        historyCountCapped: historyCount.capped,
      };
    },
  });

  const membershipKnown = membership.isResolved && membership.tier !== null;
  const membershipUnavailable = ratingAccess.showUnavailable;
  const isPro = ratingAccess.canViewHistory;

  if (isLoading) {
    return (
      <section className="mt-6 px-5">
        <div className="h-32 animate-pulse rounded-3xl bg-white/5" />
      </section>
    );
  }
  if (!data || data.players.length === 0) return null;

  const flexLeagues = data.leagues.filter(
    (l: any) => l.format === "flex_singles" || l.format === "flex_doubles",
  );
  if (flexLeagues.length === 0) return null;

  return (
    <section className="mt-6 px-5">
      <h2 className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
        Flex Leagues
      </h2>
      <div className="space-y-2">
        {data.players.map((p) => {
          const season = data.seasons.find((s: any) => s.id === p.season_id);
          if (!season) return null;
          const league = data.leagues.find((l: any) => l.id === season.league_id);
          if (!league || (league.format !== "flex_singles" && league.format !== "flex_doubles"))
            return null;
          const div = data.divisions.find((d: any) => d.id === p.division_id);
          return (
            <div key={p.id} className="rounded-2xl border border-border bg-card/40 p-3">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{league.name}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {league.sport} · {season.name}
                    {div ? ` · Div ${div.code}` : ""}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display text-base font-bold text-pearl tabular-nums">
                    {Math.round(p.rating ?? 1500)}
                  </div>
                  <div className="text-[9px] uppercase tracking-wider text-muted-foreground">
                    Rating
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded-2xl border border-border bg-card/40 p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
            <TrendingUp className="size-3" /> Rating history
          </span>
          {membershipUnavailable ? (
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Membership unavailable
            </span>
          ) : !isPro ? (
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-gold">
              <DiamondIcon className="size-3" /> Pro
            </span>
          ) : null}
        </div>
        {membershipUnavailable ? (
          <p className="text-xs text-muted-foreground">
            Rating history is unavailable until membership status can be verified.
          </p>
        ) : isPro ? (
          <RatingChart points={data.history} />
        ) : (
          <ProTeaser pointsCount={data.historyCount} countCapped={data.historyCountCapped} />
        )}
      </div>
    </section>
  );
}

function RatingChart({ points }: { points: Array<{ rating_after: number; computed_at: string }> }) {
  const path = useMemo(() => {
    if (points.length < 2) return null;
    const w = 320,
      h = 80,
      pad = 6;
    const ys = points.map((p) => p.rating_after);
    const min = Math.min(...ys),
      max = Math.max(...ys);
    const range = max - min || 1;
    const step = (w - pad * 2) / (points.length - 1);
    return points
      .map((p, i) => {
        const x = pad + i * step;
        const y = pad + (h - pad * 2) * (1 - (p.rating_after - min) / range);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [points]);

  if (points.length === 0) {
    return <div className="text-[11px] text-muted-foreground">No rating events yet.</div>;
  }
  const last = points[points.length - 1];
  return (
    <div>
      <svg viewBox="0 0 320 80" className="w-full h-20">
        {path && (
          <path
            d={path}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <div className="text-[10px] text-muted-foreground mt-1">
        {points.length} confirmed match{points.length === 1 ? "" : "es"} · Latest{" "}
        {Math.round(last.rating_after)}
      </div>
    </div>
  );
}

function ProTeaser({ pointsCount, countCapped }: { pointsCount: number; countCapped: boolean }) {
  const countLabel = formatBoundedMatchCount(pointsCount, countCapped);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-gold/40 bg-gold/[0.05] p-3">
      <Lock className="size-4 text-gold shrink-0" />
      <div className="flex-1">
        <div className="text-[12px] font-semibold text-pearl">Unlock the rating curve</div>
        <div className="text-[10px] text-muted-foreground">
          {countLabel} match event{pointsCount === 1 && !countCapped ? "" : "s"} recorded. Pro
          members see the full history graph and trend analysis.
        </div>
      </div>
    </div>
  );
}
