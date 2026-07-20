/**
 * HonoursPodium — top-3 podium for a league season. Shows 2-1-3 layout with
 * gold/silver/bronze tinted plinths and captain PlayerChip. Static, no
 * ambient animation (motion policy).
 */
import { useQuery } from "@tanstack/react-query";
import { Crown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PlayerChip } from "@/components/identity/PlayerChip";

type PodiumRow = {
  team_id: string;
  points: number;
  goals_for: number;
  goals_against: number;
  team?: {
    name: string;
    captain_user_id: string;
    captain?: {
      display_name: string | null;
      avatar_url: string | null;
      display_tier: string | null;
    } | null;
  };
};

export function HonoursPodium({ seasonId }: { seasonId: string }) {
  const { data } = useQuery({
    queryKey: ["league-honours", seasonId],
    queryFn: async () => {
      const { data: st } = await supabase
        .from("league_standings")
        .select("team_id, points, goals_for, goals_against")
        .eq("season_id", seasonId);
      const ids = (st ?? []).map((r: any) => r.team_id);
      if (!ids.length) return [] as PodiumRow[];
      const { data: teams } = await (supabase as any).rpc("list_public_league_teams", {
        _team_ids: ids,
      });
      const tmap: Record<string, any> = {};
      (teams ?? []).forEach((t: any) => {
        tmap[t.id] = {
          ...t,
          captain: {
            display_name: t.captain_display_name,
            avatar_url: t.captain_avatar_url,
            display_tier: t.captain_display_tier,
          },
        };
      });
      return [...(st ?? [])]
        .sort((a: any, b: any) => {
          if (b.points !== a.points) return b.points - a.points;
          const gdA = a.goals_for - a.goals_against,
            gdB = b.goals_for - b.goals_against;
          if (gdB !== gdA) return gdB - gdA;
          return b.goals_for - a.goals_for;
        })
        .slice(0, 3)
        .map((r: any) => ({ ...r, team: tmap[r.team_id] })) as PodiumRow[];
    },
  });

  if (!data?.length) return null;

  const first = data[0];
  const second = data[1];
  const third = data[2];

  return (
    <section className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4 glow-gold-md">
      <div className="flex items-center gap-2 mb-3">
        <Crown className="size-4 text-gold" />
        <h3 className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold">
          Honours Board
        </h3>
      </div>
      <div className="grid grid-cols-3 gap-3 items-end">
        <Plinth place={2} row={second} heightCls="h-16" tone="silver" />
        <Plinth place={1} row={first} heightCls="h-24" tone="gold" />
        <Plinth place={3} row={third} heightCls="h-12" tone="bronze" />
      </div>
    </section>
  );
}

function Plinth({
  place,
  row,
  heightCls,
  tone,
}: {
  place: 1 | 2 | 3;
  row?: PodiumRow;
  heightCls: string;
  tone: "gold" | "silver" | "bronze";
}) {
  const toneCls =
    tone === "gold"
      ? "border-gold/60 bg-gradient-gold/15 text-gold"
      : tone === "silver"
        ? "border-pearl/30 bg-pearl/5 text-pearl"
        : "border-amber-700/40 bg-amber-700/10 text-amber-300";

  if (!row?.team) {
    return (
      <div className="flex flex-col items-center gap-2 min-w-0">
        <div className="text-[10px] uppercase tracking-wider text-mist">—</div>
        <div className={`w-full ${heightCls} rounded-t-lg border ${toneCls} opacity-40`} />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2 min-w-0 w-full">
      <PlayerChip
        userId={row.team.captain_user_id}
        displayName={row.team.captain?.display_name ?? row.team.name}
        avatarUrl={row.team.captain?.avatar_url ?? null}
        tier={row.team.captain?.display_tier ?? "free"}
        size="sm"
        subline={row.team.name}
        className="flex-col text-center !gap-1 [&>div]:text-center"
      />
      <div
        className={`w-full ${heightCls} rounded-t-lg border ${toneCls} grid place-items-center font-display font-bold text-lg`}
      >
        {place}
      </div>
    </div>
  );
}
