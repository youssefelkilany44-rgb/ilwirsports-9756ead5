import { MatchCard, type MatchRow } from "./MatchCard";

/**
 * Bracket — premium responsive bracket.
 *
 * Mobile (< sm): rounds stack vertically, each round becomes a horizontally
 * scrollable card lane with a sticky round label. This avoids the tiny,
 * unreadable horizontal-only layout that previously felt "functional".
 *
 * Desktop (>= sm): classic left-to-right rounds laid out side-by-side.
 */
export function Bracket({
  matches,
  teamNames,
}: {
  matches: MatchRow[];
  teamNames: Record<string, string>;
}) {
  const rounds = new Map<number, MatchRow[]>();
  for (const m of matches) {
    if (!rounds.has(m.round)) rounds.set(m.round, []);
    rounds.get(m.round)!.push(m);
  }
  const sorted = [...rounds.entries()].sort(([a], [b]) => a - b);
  const finalRound = sorted.length ? sorted[sorted.length - 1][0] : null;

  return (
    <>
      {/* Mobile: stacked rounds */}
      <div className="sm:hidden space-y-5">
        {sorted.map(([round, list]) => (
          <section key={round}>
            <div className="flex items-center justify-between mb-2 px-1">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                {round === finalRound ? "Final" : `Round ${round}`}
              </h3>
              <span className="text-[10px] text-muted-foreground/70">
                {list.length} {list.length === 1 ? "match" : "matches"}
              </span>
            </div>
            <div className="space-y-2">
              {list
                .sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0))
                .map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    homeName={m.home_team_id ? teamNames[m.home_team_id] : undefined}
                    awayName={m.away_team_id ? teamNames[m.away_team_id] : undefined}
                  />
                ))}
            </div>
          </section>
        ))}
      </div>

      {/* Desktop / tablet: classic side-by-side rounds */}
      <div className="hidden sm:block overflow-x-auto -mx-4 px-4">
        <div className="flex gap-4 min-w-max pb-4">
          {sorted.map(([round, list]) => (
            <div key={round} className="flex flex-col gap-3 min-w-[240px]">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                {round === finalRound ? "Final" : `Round ${round}`}
              </div>
              <div className="flex flex-col gap-3 justify-around flex-1">
                {list
                  .sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0))
                  .map((m) => (
                    <MatchCard
                      key={m.id}
                      match={m}
                      homeName={m.home_team_id ? teamNames[m.home_team_id] : undefined}
                      awayName={m.away_team_id ? teamNames[m.away_team_id] : undefined}
                    />
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
