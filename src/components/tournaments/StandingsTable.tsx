import type { MatchRow } from "./MatchCard";

type Row = {
  team_id: string;
  name: string;
  P: number;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
  GD: number;
  Pts: number;
};

export function StandingsTable({
  matches,
  teams,
}: {
  matches: MatchRow[];
  teams: { id: string; name: string }[];
}) {
  const map = new Map<string, Row>();
  for (const t of teams) {
    map.set(t.id, {
      team_id: t.id,
      name: t.name,
      P: 0,
      W: 0,
      D: 0,
      L: 0,
      GF: 0,
      GA: 0,
      GD: 0,
      Pts: 0,
    });
  }
  for (const m of matches) {
    if (!m.completed_at || !m.home_team_id || !m.away_team_id) continue;
    const h = map.get(m.home_team_id);
    const a = map.get(m.away_team_id);
    if (!h || !a) continue;
    const hs = m.home_score ?? 0;
    const as = m.away_score ?? 0;
    h.P++;
    a.P++;
    h.GF += hs;
    h.GA += as;
    a.GF += as;
    a.GA += hs;
    if (hs > as) {
      h.W++;
      a.L++;
      h.Pts += 3;
    } else if (hs < as) {
      a.W++;
      h.L++;
      a.Pts += 3;
    } else {
      h.D++;
      a.D++;
      h.Pts++;
      a.Pts++;
    }
    h.GD = h.GF - h.GA;
    a.GD = a.GF - a.GA;
  }
  const rows = [...map.values()].sort((a, b) => b.Pts - a.Pts || b.GD - a.GD || b.GF - a.GF);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wider text-muted-foreground border-b border-border">
            <th className="text-left py-2 pr-2">#</th>
            <th className="text-left py-2 pr-2">Team</th>
            <th className="py-2 px-1">P</th>
            <th className="py-2 px-1">W</th>
            <th className="py-2 px-1">D</th>
            <th className="py-2 px-1">L</th>
            <th className="py-2 px-1">GD</th>
            <th className="py-2 px-1 font-semibold text-foreground">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team_id} className="border-b border-border/50">
              <td className="py-2 pr-2 text-muted-foreground">{i + 1}</td>
              <td className="py-2 pr-2">{r.name}</td>
              <td className="py-2 px-1 text-center tabular-nums">{r.P}</td>
              <td className="py-2 px-1 text-center tabular-nums">{r.W}</td>
              <td className="py-2 px-1 text-center tabular-nums">{r.D}</td>
              <td className="py-2 px-1 text-center tabular-nums">{r.L}</td>
              <td className="py-2 px-1 text-center tabular-nums">{r.GD}</td>
              <td className="py-2 px-1 text-center tabular-nums font-semibold text-primary">
                {r.Pts}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
