import { Link } from "@tanstack/react-router";
import { matchWhenText } from "@/lib/tournament-schedule";

export type MatchRow = {
  id: string;
  tournament_id: string;
  round: number;
  bracket_slot: number | null;
  home_team_id: string | null;
  away_team_id: string | null;
  home_score: number | null;
  away_score: number | null;
  completed_at: string | null;
  scheduled_at?: string | null;
};

export function MatchCard({
  match,
  homeName,
  awayName,
}: {
  match: MatchRow;
  homeName?: string;
  awayName?: string;
}) {
  const done = !!match.completed_at;
  const homeWin = done && (match.home_score ?? 0) > (match.away_score ?? 0);
  const awayWin = done && (match.away_score ?? 0) > (match.home_score ?? 0);
  return (
    <Link
      to="/tournaments/$tournamentId/matches/$matchId"
      params={{ tournamentId: match.tournament_id, matchId: match.id }}
      className="block rounded-xl border border-border bg-card/60 p-3 hover:border-primary/40 transition"
    >
      <div className="flex items-center justify-between text-sm">
        <span className={homeWin ? "font-semibold text-primary" : "text-foreground/90"}>
          {homeName ?? "TBD"}
        </span>
        <span className="tabular-nums text-foreground">{match.home_score ?? "-"}</span>
      </div>
      <div className="flex items-center justify-between text-sm mt-1">
        <span className={awayWin ? "font-semibold text-primary" : "text-foreground/90"}>
          {awayName ?? "TBD"}
        </span>
        <span className="tabular-nums text-foreground">{match.away_score ?? "-"}</span>
      </div>
      {/* Was the literal string "Scheduled" on every card -- including matches
          nobody had scheduled, and never with a time. */}
      <div className="mt-2 text-[10px] uppercase tracking-wider text-muted-foreground">
        {matchWhenText(match, new Date())}
      </div>
    </Link>
  );
}
