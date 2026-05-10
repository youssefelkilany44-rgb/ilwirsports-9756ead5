import { MatchCard, type MatchRow } from "./MatchCard";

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
  return (
    <div className="overflow-x-auto -mx-4 px-4">
      <div className="flex gap-4 min-w-max pb-4">
        {sorted.map(([round, list]) => (
          <div key={round} className="flex flex-col gap-3 min-w-[220px]">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Round {round}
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
  );
}
