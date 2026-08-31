import { MatchCard, type MatchRow } from "./MatchCard";
import { ClubAffiliationBadge, type AffiliationClub } from "@/components/clubs/ClubAffiliationBadge";

/**
 * Bracket — premium responsive bracket.
 *
 * Mobile (< sm): rounds stack vertically, each round becomes a horizontally
 * scrollable card lane with a sticky round label. This avoids the tiny,
 * unreadable horizontal-only layout that previously felt "functional".
 *
 * Desktop (>= sm): classic left-to-right rounds laid out side-by-side, with
 * connector stubs from each match toward the next round.
 */

/** Real knockout names from the data: the last round is the Grand Final,
 *  the one before it the semis, then the quarters. Earlier rounds stay
 *  "Round N" rather than pretending a 5-round ladder has a fancy name. */
function roundLabel(round: number, finalRound: number): string {
  if (round === finalRound) return "Grand Final";
  if (round === finalRound - 1) return "Semi Finals";
  if (round === finalRound - 2) return "Quarter Finals";
  return `Round ${round}`;
}

export function Bracket({
  matches,
  teamNames,
  teamClubs,
}: {
  matches: MatchRow[];
  teamNames: Record<string, string>;
  /** team_id -> the club that team represents (tournament_teams.club_id). */
  teamClubs?: Record<string, AffiliationClub | null>;
}) {
  const rounds = new Map<number, MatchRow[]>();
  for (const m of matches) {
    if (!rounds.has(m.round)) rounds.set(m.round, []);
    rounds.get(m.round)!.push(m);
  }
  const sorted = [...rounds.entries()].sort(([a], [b]) => a - b);
  const finalRound = sorted.length ? sorted[sorted.length - 1][0] : null;

  const renderRound = ([round, list]: [number, MatchRow[]], desktop: boolean) => (
    <section key={round} className={desktop ? "relative flex flex-col gap-3 min-w-[240px]" : ""}>
      <div
        className={`flex items-center justify-between mb-2 px-1 ${
          desktop ? "" : ""
        }`}
      >
        <h3
          className={`font-bold uppercase tracking-[0.18em] text-muted-foreground ${
            round === finalRound ? "text-gold" : ""
          } ${desktop ? "text-xs" : "text-[11px]"}`}
        >
          {roundLabel(round, finalRound ?? round)}
        </h3>
        <span className="text-[10px] text-muted-foreground/70">
          {list.length} {list.length === 1 ? "match" : "matches"}
        </span>
      </div>
      <div className={desktop ? "flex flex-col gap-3 justify-around flex-1" : "space-y-2"}>
        {list
          .sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0))
          .map((m) => (
            <div key={m.id} className={desktop && round !== finalRound ? "relative" : ""}>
              <MatchCard
                match={m}
                homeName={m.home_team_id ? teamNames[m.home_team_id] : undefined}
                awayName={m.away_team_id ? teamNames[m.away_team_id] : undefined}
              />
              {teamClubs && (
                <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
                  <ClubAffiliationBadge
                    clubId={m.home_team_id ? teamClubs[m.home_team_id]?.id ?? null : null}
                    clubName={m.home_team_id ? teamClubs[m.home_team_id]?.name ?? null : null}
                    logoUrl={m.home_team_id ? teamClubs[m.home_team_id]?.logo_url ?? null : null}
                    size="xs"
                  />
                  <ClubAffiliationBadge
                    clubId={m.away_team_id ? teamClubs[m.away_team_id]?.id ?? null : null}
                    clubName={m.away_team_id ? teamClubs[m.away_team_id]?.name ?? null : null}
                    logoUrl={m.away_team_id ? teamClubs[m.away_team_id]?.logo_url ?? null : null}
                    size="xs"
                  />
                </div>
              )}
              {/* Connector stub: this match feeds the next round. A single
                  stub per card is robust at any round height; the merged
                  pair-bracket needs measured layout and would lie at every
                  odd count. */}
              {desktop && round !== finalRound && (
                <>
                  <span
                    aria-hidden
                    className="absolute top-1/2 -right-4 h-px w-4 bg-border"
                  />
                  <span
                    aria-hidden
                    className="absolute top-1/2 -right-4 size-1.5 -translate-y-1/2 rounded-full bg-gold/50"
                  />
                </>
              )}
            </div>
          ))}
      </div>
    </section>
  );

  return (
    <>
      {/* Mobile: stacked rounds */}
      <div className="sm:hidden space-y-5">
        {sorted.map(([round, list]) => renderRound([round, list], false))}
      </div>

      {/* Desktop / tablet: classic side-by-side rounds */}
      <div className="hidden sm:block overflow-x-auto -mx-4 px-4">
        <div className="flex gap-4 min-w-max pb-4">
          {sorted.map(([round, list]) => renderRound([round, list], true))}
        </div>
      </div>
    </>
  );
}
