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

/** Same calendar day as kick-off and not finished — the honest "live-ish"
 *  signal. There is no match clock anywhere in the schema, so no fake 38:00;
 *  the pulse says "this is today's match", nothing more. */
function isMatchday(match: MatchRow, now: Date): boolean {
  if (match.completed_at || !match.scheduled_at) return false;
  const kick = new Date(match.scheduled_at);
  if (Number.isNaN(kick.getTime())) return false;
  return kick.toDateString() === now.toDateString();
}

export function MatchCard({
  match,
  homeName,
  awayName,
  now = new Date(),
}: {
  match: MatchRow;
  homeName?: string;
  awayName?: string;
  now?: Date;
}) {
  const done = !!match.completed_at;
  const live = isMatchday(match, now);
  const homeWin = done && (match.home_score ?? 0) > (match.away_score ?? 0);
  const awayWin = done && (match.away_score ?? 0) > (match.home_score ?? 0);
  return (
    <Link
      to="/tournaments/$tournamentId/matches/$matchId"
      params={{ tournamentId: match.tournament_id, matchId: match.id }}
      className={`block rounded-xl border bg-card/60 p-3 transition hover:border-primary/40 ${
        live
          ? "border-emerald-core/50 shadow-[0_0_24px_-10px_oklch(0.45_0.16_160/0.55)]"
          : "border-border"
      }`}
    >
      <div className="flex items-center justify-between text-sm">
        <span className={homeWin ? "font-semibold text-primary" : "text-foreground/90"}>
          {homeName ?? "TBD"}
        </span>
        <span className="font-mono text-sm font-bold tabular-nums tracking-tight text-pearl">
          {match.home_score ?? "–"}
        </span>
      </div>
      <div className="flex items-center justify-between text-sm mt-1">
        <span className={awayWin ? "font-semibold text-primary" : "text-foreground/90"}>
          {awayName ?? "TBD"}
        </span>
        <span className="font-mono text-sm font-bold tabular-nums tracking-tight text-pearl">
          {match.away_score ?? "–"}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-muted-foreground">
        {/* Was the literal string "Scheduled" on every card -- including matches
            nobody had scheduled, and never with a time. */}
        <span className="font-mono">{matchWhenText(match, now)}</span>
        {live && (
          <span className="inline-flex shrink-0 items-center gap-1.5 font-mono font-bold uppercase tracking-[0.18em] text-emerald-glow">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-glow opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-1.5 rounded-full bg-emerald-glow" />
            </span>
            Matchday
          </span>
        )}
      </div>
    </Link>
  );
}
