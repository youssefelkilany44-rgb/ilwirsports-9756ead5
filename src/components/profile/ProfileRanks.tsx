import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getMyLeaderboardRanks, type MyRank } from "@/lib/leaderboards.functions";

const LABELS: Record<string, string> = {
  xp: "XP",
  sessions_hosted: "Hosted",
  attendance: "Attended",
  mvp: "MVPs",
  streak: "Streak",
};

/**
 * Compact strip showing the user's global all-time rank across boards.
 * Links to the full Leaderboards page.
 */
export function ProfileRanks() {
  const { user } = useAuth();
  const fn = useServerFn(getMyLeaderboardRanks);
  const { data } = useQuery({
    queryKey: ["my-ranks", user?.id],
    queryFn: () => fn({}),
    enabled: !!user,
    staleTime: 60_000,
  });

  const ranks = (data ?? []).filter((r: MyRank) => LABELS[r.board_type]);
  if (!ranks.length) return null;

  return (
    <section className="mx-5 mt-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs uppercase tracking-[0.18em] text-muted-foreground inline-flex items-center gap-1.5">
          <Trophy className="size-3.5 text-primary" /> Your ranks
        </h3>
        <Link to="/leaderboards" className="text-[11px] text-primary">View all</Link>
      </div>
      <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
        {ranks.map((r) => (
          <Link
            key={`${r.board_type}-${r.period}-${r.scope_type}-${r.scope_value}`}
            to="/leaderboards"
            className="flex-shrink-0 rounded-xl border border-border bg-card px-3 py-2 min-w-[88px]"
          >
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {LABELS[r.board_type]}
            </div>
            <div className="text-sm font-bold tabular-nums">#{r.rank}</div>
          </Link>
        ))}
      </div>
    </section>
  );
}
