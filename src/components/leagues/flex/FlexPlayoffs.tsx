import { SubTabSkeleton } from "./FlexLeagueShell";
/**
 * FlexPlayoffs — Step 19v2 4d: read-only playoffs bracket for a closed
 * flex season. Derives an 8-seed single-elimination bracket from the final
 * `flex_standings`. Winners per round are inferred from confirmed
 * head-to-head results in `flex_matches` + `flex_match_results` for the
 * season (1v8, 4v5, 3v6, 2v7 → QF; QF winners → SF; SF winners → Final).
 *
 * If a matchup has no confirmed result yet, the slot is left as "TBD" and
 * downstream rounds show the seed of the higher-ranked side as the
 * provisional placeholder. This keeps the bracket meaningful without
 * fabricating outcomes.
 */
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { ClubAffiliationBadge } from "@/components/clubs/ClubAffiliationBadge";

type Seed = {
  user_id: string;
  rank: number;
  display_name: string | null;
  rating: number;
  avatar_url: string | null;
  tier: string | null;
  club: { id: string; name: string; logo_url: string | null; listing_kind: string | null } | null;
};

type Slot = {
  seed: number | null;
  user_id: string | null;
  name: string;
  rating: number | null;
  decided: boolean; // true when this slot comes from a confirmed result
  avatar_url: string | null;
  tier: string | null;
  club: Seed["club"];
};

type Pair = { a: Slot; b: Slot; winner: Slot | null };

export function FlexPlayoffs({
  seasonId,
  seasonStatus,
  divisionId,
}: {
  seasonId: string | null;
  seasonStatus: string | null;
  divisionId: string | null;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["flex-playoffs", seasonId, divisionId],
    enabled: !!seasonId,
    queryFn: async () => {
      if (!seasonId) return null;
      // 1) top 8 by Honours → set diff → sets won
      let sq = supabase
        .from("flex_standings")
        .select("user_id, league_points, sets_for, sets_against")
        .eq("season_id", seasonId);
      if (divisionId) sq = sq.eq("division_id", divisionId);
      const { data: standings } = await sq;
      const top = [...(standings ?? [])]
        .sort((a: any, b: any) => {
          if (b.league_points !== a.league_points) return b.league_points - a.league_points;
          const sd = b.sets_for - b.sets_against - (a.sets_for - a.sets_against);
          if (sd) return sd;
          return b.sets_for - a.sets_for;
        })
        .slice(0, 8);
      if (!top.length) return { seeds: [] as Seed[], pairs: [] as Pair[][] };

      const ids = top.map((r: any) => r.user_id);
      // flex_players.club_id (migration 20260901040000, live) says who each
      // seed represents. One clubs read fills every badge; the badge itself
      // filters directory hubs and spells Independent for NULL.
      const [{ data: players }, { data: profs }] = await Promise.all([
        supabase
          .from("flex_players")
          .select("user_id, rating, club_id")
          .eq("season_id", seasonId)
          .in("user_id", ids),
        supabase
          .from("profiles")
          .select("id, display_name, avatar_url, display_tier")
          .in("id", ids),
      ]);
      const pmap: Record<string, number> = {};
      const pclub: Record<string, string | null> = {};
      (players ?? []).forEach((p: any) => {
        pmap[p.user_id] = Number(p.rating ?? 1500);
        pclub[p.user_id] = p.club_id ?? null;
      });
      const clubIds = [...new Set(Object.values(pclub).filter(Boolean))] as string[];
      const clubById: Record<string, { id: string; name: string; logo_url: string | null; listing_kind: string | null }> = {};
      if (clubIds.length) {
        const { data: clubRows } = await (supabase.from("clubs") as any)
          .select("id, name, logo_url, listing_kind")
          .in("id", clubIds);
        (clubRows ?? []).forEach((c: any) => {
          clubById[c.id] = c;
        });
      }
      const profMap: Record<
        string,
        { name: string | null; avatar: string | null; tier: string | null }
      > = {};
      (profs ?? []).forEach((p: any) => {
        profMap[p.id] = { name: p.display_name, avatar: p.avatar_url, tier: p.display_tier };
      });

      const seeds: Seed[] = top.map((r: any, i: number) => ({
        user_id: r.user_id,
        rank: i + 1,
        display_name: profMap[r.user_id]?.name ?? "Player",
        rating: pmap[r.user_id] ?? 1500,
        avatar_url: profMap[r.user_id]?.avatar ?? null,
        tier: profMap[r.user_id]?.tier ?? null,
        club: pclub[r.user_id] ? clubById[pclub[r.user_id]!] ?? null : null,
      }));

      // 2) confirmed head-to-head results in this season
      let mq = supabase
        .from("flex_matches")
        .select("id, side_a_player_id, side_b_player_id")
        .eq("season_id", seasonId);
      if (divisionId) mq = mq.eq("division_id", divisionId);
      const { data: matches } = await mq;
      const matchIds = (matches ?? []).map((m: any) => m.id);
      const matchMap: Record<string, { a: string; b: string }> = {};
      (matches ?? []).forEach((m: any) => {
        if (m.side_a_player_id && m.side_b_player_id) {
          matchMap[m.id] = { a: m.side_a_player_id, b: m.side_b_player_id };
        }
      });
      const { data: results } = matchIds.length
        ? await supabase
            .from("flex_match_results")
            .select("match_id, winner_side, status, confirmed_at")
            .in("match_id", matchIds)
            // auto_confirmed is a settled result, not a pending one. Dropping
            // it left a played knockout tie showing "TBD" and the bracket
            // advancing nobody, while the standings the seeding came from had
            // already counted that same match.
            .in("status", ["confirmed", "auto_confirmed"])
            .order("confirmed_at", { ascending: false })
        : { data: [] as any[] };

      // winners[key("u1","u2")] = winnerId
      const winners: Record<string, string> = {};
      (results ?? []).forEach((r: any) => {
        const m = matchMap[r.match_id];
        if (!m) return;
        const winner = r.winner_side === "a" ? m.a : m.b;
        const key = pairKey(m.a, m.b);
        if (!(key in winners)) winners[key] = winner; // keep most-recent confirmed
      });

      const EMPTY_SLOT: Slot = {
        seed: null,
        user_id: null,
        name: "TBD",
        rating: null,
        decided: false,
        avatar_url: null,
        tier: null,
        club: null,
      };
      const slotOf = (seed: Seed | null, decided = true): Slot => ({
        seed: seed?.rank ?? null,
        user_id: seed?.user_id ?? null,
        name: seed?.display_name ?? "TBD",
        rating: seed?.rating ?? null,
        decided,
        avatar_url: seed?.avatar_url ?? null,
        tier: seed?.tier ?? null,
        club: seed?.club ?? null,
      });
      const winnerOf = (a: Seed, b: Seed): { winner: Slot | null; provisional: Slot } => {
        const key = pairKey(a.user_id, b.user_id);
        const wid = winners[key];
        if (!wid) {
          // provisional = higher seed (lower rank number)
          return { winner: null, provisional: slotOf(a.rank < b.rank ? a : b, false) };
        }
        const won = wid === a.user_id ? a : b;
        return { winner: slotOf(won, true), provisional: slotOf(won, true) };
      };
      const slotToSeed = (s: Slot): Seed => ({
        user_id: s.user_id!,
        rank: s.seed ?? 99,
        display_name: s.name,
        rating: s.rating ?? 1500,
        avatar_url: s.avatar_url,
        tier: s.tier,
        club: s.club,
      });

      // QF pairings 1v8, 4v5, 3v6, 2v7 (standard 8-seed)
      const pad = (i: number): Seed | null => seeds[i] ?? null;
      const qfDefs: Array<[number, number]> = [
        [0, 7],
        [3, 4],
        [2, 5],
        [1, 6],
      ];
      const qf: Pair[] = qfDefs.map(([i, j]) => {
        const a = pad(i);
        const b = pad(j);
        const aSlot = slotOf(a);
        const bSlot = slotOf(b);
        if (!a || !b)
          return { a: aSlot, b: bSlot, winner: a && !b ? aSlot : b && !a ? bSlot : null };
        const { winner, provisional } = winnerOf(a, b);
        return { a: aSlot, b: bSlot, winner: winner ?? provisional };
      });

      const sfWinners = (idx: number): Slot => qf[idx].winner ?? EMPTY_SLOT;
      const sfPair = (i: number, j: number): Pair => {
        const a = sfWinners(i);
        const b = sfWinners(j);
        if (!a.user_id || !b.user_id) return { a, b, winner: null };
        const { winner, provisional } = winnerOf(slotToSeed(a), slotToSeed(b));
        return { a, b, winner: winner ?? provisional };
      };
      const sf: Pair[] = [sfPair(0, 1), sfPair(2, 3)];

      const fa = sf[0].winner;
      const fb = sf[1].winner;
      let final: Pair;
      if (fa?.user_id && fb?.user_id) {
        const { winner, provisional } = winnerOf(slotToSeed(fa), slotToSeed(fb));
        final = { a: fa, b: fb, winner: winner ?? provisional };
      } else {
        final = { a: fa ?? EMPTY_SLOT, b: fb ?? EMPTY_SLOT, winner: null };
      }

      return { seeds, pairs: [qf, sf, [final]] as Pair[][] };
    },
  });

  if (!seasonId) {
    return <div className="px-4 mt-6 text-sm text-muted-foreground">No active season.</div>;
  }
  if (isLoading) return <SubTabSkeleton />;
  if (!data || !data.seeds.length) {
    return (
      <div className="px-4 mt-5">
        <div className="rounded-2xl border border-dashed border-border bg-card/30 p-6 text-center">
          <div className="text-sm font-semibold">Playoffs unlock at season close</div>
          <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed max-w-sm mx-auto">
            Once the season is completed and standings are final, the top 8 of this division enter a
            single-elimination knockout. Confirmed head-to-head results determine each round.
          </p>
        </div>
      </div>
    );
  }

  const isClosed = seasonStatus === "completed";
  const titles = ["Quarter-finals", "Semi-finals", "Final"];

  return (
    <div className="px-4 mt-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
          <Trophy className="size-3.5 text-amber-400" /> Knockout bracket
        </div>
        <span
          className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border ${
            isClosed
              ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
              : "border-border text-muted-foreground"
          }`}
        >
          {isClosed ? "Final" : "Provisional"}
        </span>
      </div>

      <div className="overflow-x-auto -mx-4 px-4 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex gap-4 min-w-max pb-4">
          {data.pairs.map((round, ri) => (
            <div key={ri} className="flex flex-col gap-3 min-w-[78vw] sm:min-w-[240px] snap-start">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {titles[ri]}
              </div>
              <div className="flex flex-col gap-3 justify-around flex-1">
                {round.map((p, pi) => (
                  <PairCard key={pi} pair={p} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PairCard({ pair }: { pair: Pair }) {
  const winnerId = pair.winner?.user_id ?? null;
  return (
    <div className="rounded-2xl border border-border bg-card/60 overflow-hidden">
      <SlotRow slot={pair.a} winner={!!winnerId && pair.a.user_id === winnerId} />
      <div className="border-t border-border/40" />
      <SlotRow slot={pair.b} winner={!!winnerId && pair.b.user_id === winnerId} />
    </div>
  );
}

function SlotRow({ slot, winner }: { slot: Slot; winner: boolean }) {
  return (
    <div
      className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${
        winner ? "bg-emerald-glow/[0.07]" : ""
      }`}
    >
      <div className="min-w-0 flex items-center gap-2">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-border/60 bg-background/40 text-[10px] font-semibold tabular-nums text-muted-foreground">
          {slot.seed ?? "—"}
        </span>
        {slot.user_id ? (
          <AvatarTier
            userId={slot.user_id}
            avatarUrl={slot.avatar_url}
            displayName={slot.name}
            tier={asDisplayTier(slot.tier ?? "free")}
            size={22}
            noOpen
          />
        ) : (
          <span
            className="h-[22px] w-[22px] shrink-0 rounded-full border border-dashed border-border/60"
            aria-hidden
          />
        )}
        <span
          className={`truncate ${winner ? "text-emerald-glow font-semibold" : !slot.decided ? "text-muted-foreground italic" : ""}`}
        >
          {slot.name}
        </span>
        <ClubAffiliationBadge
          clubId={slot.club?.id ?? null}
          clubName={slot.club?.name ?? null}
          logoUrl={slot.club?.logo_url ?? null}
          size="xs"
        />
      </div>
      {slot.rating != null && (
        <span className="text-[10px] tabular-nums text-muted-foreground shrink-0">
          {Math.round(slot.rating)}
        </span>
      )}
    </div>
  );
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
