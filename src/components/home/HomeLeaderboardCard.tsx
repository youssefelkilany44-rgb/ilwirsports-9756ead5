/**
 * Home → Leaderboards entry card.
 * Live, not static: shows the signed-in user's best current standing from
 * `leaderboard_entries`, with ▲▼ movement vs prev_rank. Styled to match the
 * Tournaments / Explore Clubs entry cards on the home feed.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy, ArrowUp, ArrowDown, Minus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  getMyLeaderboardRanks,
  type MyRank,
} from "@/lib/leaderboards.functions";

const BOARD_LABEL: Record<string, string> = {
  xp: "XP",
  sessions_hosted: "Hosted",
  attendance: "Attended",
  mvp: "MVPs",
  goals: "Top Scorers",
  assists: "Top Assists",
  streak: "Streak",
};

function pickBest(ranks: MyRank[] | undefined): MyRank | null {
  if (!ranks?.length) return null;
  // Lowest rank number wins; tie-break by board priority.
  const priority = ["xp", "mvp", "sessions_hosted", "attendance", "streak"];
  return [...ranks]
    .filter((r) => BOARD_LABEL[r.board_type])
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return priority.indexOf(a.board_type) - priority.indexOf(b.board_type);
    })[0] ?? null;
}

function Move({ rank, prev }: { rank: number; prev: number | null }) {
  if (prev == null) return <Minus className="h-3 w-3 text-mist" aria-label="new" />;
  const diff = prev - rank;
  if (diff > 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-emerald-glow text-[11px] tabular-nums">
        <ArrowUp className="h-3 w-3" />
        {diff}
      </span>
    );
  if (diff < 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-rose-400 text-[11px] tabular-nums">
        <ArrowDown className="h-3 w-3" />
        {-diff}
      </span>
    );
  return <Minus className="h-3 w-3 text-mist" />;
}

export function HomeLeaderboardCard() {
  const { user } = useAuth();
  const fn = useServerFn(getMyLeaderboardRanks);
  const { data } = useQuery({
    queryKey: ["home-best-rank", user?.id],
    queryFn: () => fn({}),
    enabled: !!user,
    staleTime: 60_000,
  });

  const best = pickBest(data);

  return (
    <Link
      to="/leaderboards"
      className="mx-5 mt-4 block overflow-hidden rounded-3xl border border-gold/30 bg-card shadow-gold-soft transition hover:-translate-y-0.5 hover:border-gold/60"
    >
      <div className="flex items-center gap-3 p-5">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
          <Trophy className="h-6 w-6 text-onyx" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
            🏆 Leaderboards
          </p>
          {best ? (
            <>
              <p className="font-display text-base font-bold text-pearl line-clamp-1">
                You're #{best.rank} · {BOARD_LABEL[best.board_type]}
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] text-mist">
                <Move rank={best.rank} prev={best.prev_rank} />
                <span>vs last refresh · global all-time</span>
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-base font-bold text-pearl line-clamp-1">
                Climb the ranks
              </p>
              <p className="text-[11px] text-mist">
                Play your first session to enter the boards
              </p>
            </>
          )}
        </div>
        <span className="rounded-full bg-gold px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx">
          View
        </span>
      </div>
    </Link>
  );
}
