/* eslint-disable @typescript-eslint/no-explicit-any -- the league fixtures read mirrors the route's loose client shape */
/**
 * Spec 024 US4 (T034, FR-008, FR-034, SC-009): the team page content for a signed-in visitor, shown above
 * the captain's tabs. The squad lists display names only (listTeamRoster merges them from profiles). The
 * results list confirmed played matches only, a pending or draft sheet never shows. Copy is local English
 * until it moves to i18n resources.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { listTeamRoster } from "@/lib/league-roster.functions";

// i18n: move to resources
const COPY = {
  squadLoading: "Loading the squad…",
  squadError: "The squad could not load. Try again in a moment.",
  squadEmpty: "No squad yet",
  squadLabel: "Squad",
  resultsLoading: "Loading results…",
  resultsError: "The results could not load. Try again in a moment.",
  resultsEmpty: "No results yet",
  resultsLabel: "Results",
  player: "Player",
  won: "Won",
  drawn: "Drawn",
  lost: "Lost",
};

export interface TeamResult {
  id: string;
  round: number;
  home_team_id: string;
  away_team_id: string;
  home_score: number;
  away_score: number;
  home_name: string;
  away_name: string;
}

/** Confirmed played matches only. A legacy NULL sheet counts as confirmed, as the standings gate does. */
export function confirmedResultsFor(rows: readonly any[], teamId: string): TeamResult[] {
  return rows
    .filter(
      (r) =>
        r.status === "played" &&
        (r.sheet_status ?? "confirmed") === "confirmed" &&
        r.home_score !== null &&
        r.away_score !== null &&
        (r.home_team_id === teamId || r.away_team_id === teamId),
    )
    .map((r) => ({
      id: r.id as string,
      round: r.round as number,
      home_team_id: r.home_team_id as string,
      away_team_id: r.away_team_id as string,
      home_score: r.home_score as number,
      away_score: r.away_score as number,
      home_name: (r.home?.name as string | undefined) ?? "Home",
      away_name: (r.away?.name as string | undefined) ?? "Away",
    }));
}

/** The team's own result word for one match. */
export function resultWordFor(result: TeamResult, teamId: string): "won" | "drawn" | "lost" {
  const isHome = result.home_team_id === teamId;
  const own = isHome ? result.home_score : result.away_score;
  const other = isHome ? result.away_score : result.home_score;
  if (own > other) return "won";
  if (own === other) return "drawn";
  return "lost";
}

async function loadTeamResults(teamId: string): Promise<TeamResult[]> {
  const { data, error } = await (supabase as any)
    .from("league_fixtures")
    .select(
      "id, round, status, sheet_status, home_score, away_score, home_team_id, away_team_id, home:home_team_id(name), away:away_team_id(name)",
    )
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
    .order("round", { ascending: true });
  if (error) throw new Error(error.message);
  return confirmedResultsFor((data ?? []) as any[], teamId);
}

export function TeamSquadAndResults({ teamId }: { teamId: string }) {
  const rosterFn = useServerFn(listTeamRoster);

  const squad = useQuery({
    queryKey: ["team-public-squad", teamId],
    queryFn: () => rosterFn({ data: { team_id: teamId } }),
  });
  const results = useQuery({
    queryKey: ["team-public-results", teamId],
    queryFn: () => loadTeamResults(teamId),
  });

  const players = squad.data?.players ?? [];

  return (
    <div className="space-y-6">
      <section aria-labelledby={`${teamId}-squad`} className="space-y-2">
        <h2 id={`${teamId}-squad`} className="text-sm font-semibold text-foreground">
          {COPY.squadLabel}
        </h2>
        {squad.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            {COPY.squadLoading}
          </p>
        ) : squad.isError ? (
          <p role="alert" className="text-sm text-rose-200">
            {COPY.squadError}
          </p>
        ) : players.length === 0 ? (
          <p className="text-sm text-muted-foreground">{COPY.squadEmpty}</p>
        ) : (
          <ul
            aria-label={COPY.squadLabel}
            className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border"
          >
            {players.map((p) => (
              <li key={p.id} className="bg-card/60 px-3 py-3 text-sm text-foreground">
                {p.profiles?.display_name ?? COPY.player}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${teamId}-results`} className="space-y-2">
        <h2 id={`${teamId}-results`} className="text-sm font-semibold text-foreground">
          {COPY.resultsLabel}
        </h2>
        {results.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            {COPY.resultsLoading}
          </p>
        ) : results.isError ? (
          <p role="alert" className="text-sm text-rose-200">
            {COPY.resultsError}
          </p>
        ) : (results.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{COPY.resultsEmpty}</p>
        ) : (
          <ul
            aria-label={COPY.resultsLabel}
            className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border"
          >
            {(results.data ?? []).map((r) => (
              <li key={r.id} className="space-y-0.5 bg-card/60 px-3 py-3 text-sm">
                <p className="text-xs text-muted-foreground">
                  {`Round ${r.round} · ${COPY[resultWordFor(r, teamId)]}`}
                </p>
                <p className="text-foreground">
                  {`${r.home_name} ${r.home_score} — ${r.away_score} ${r.away_name}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
