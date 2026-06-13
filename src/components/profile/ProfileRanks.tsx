import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy, ArrowUp, ArrowDown, Minus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getMyLeaderboardRanks, type MyRank } from "@/lib/leaderboards.functions";
import { XpGuidanceCard } from "@/components/common/XpGuidanceCard";

const LABELS: Record<string, string> = {
  xp: "XP",
  sessions_hosted: "Hosted",
  attendance: "Attended",
  mvp: "MVPs",
  streak: "Streak",
};

const UNIT: Record<string, string> = {
  xp: "XP",
  sessions_hosted: "sessions",
  attendance: "attended",
  mvp: "MVPs",
  streak: "days",
};

function Move({ rank, prev }: { rank: number; prev: number | null }) {
  if (prev == null)
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-mist">
        <Minus className="h-3 w-3" />
        new
      </span>
    );
  const diff = prev - rank;
  if (diff > 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] tabular-nums text-emerald-glow">
        <ArrowUp className="h-3 w-3" />
        {diff}
      </span>
    );
  if (diff < 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] tabular-nums text-rose-400">
        <ArrowDown className="h-3 w-3" />
        {-diff}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-mist">
      <Minus className="h-3 w-3" />0
    </span>
  );
}

function RankCard({ r }: { r: MyRank }) {
  const label = LABELS[r.board_type] ?? r.board_type;
  const unit = UNIT[r.board_type] ?? "";
  const gap =
    r.next_score != null && r.next_score > r.score
      ? Math.round(r.next_score - r.score)
      : null;

  return (
    <Link
      to="/leaderboards"
      className="block rounded-2xl border border-gold/20 bg-card p-3.5 transition hover:border-gold/50 hover:shadow-gold-soft"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-gold">
            {label}
          </p>
          <p className="font-display text-2xl font-black leading-none tabular-nums text-pearl">
            #{r.rank}
          </p>
          <p className="mt-1 text-[11px] text-mist">
            {Math.round(r.score).toLocaleString()} {unit}
          </p>
        </div>
        <Move rank={r.rank} prev={r.prev_rank} />
      </div>
      {gap != null && (
        <p className="mt-2 text-[11px] text-emerald-glow">
          {gap.toLocaleString()} {unit} to overtake #{r.rank - 1}
        </p>
      )}
      {r.rank === 1 && (
        <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
          👑 Leading the board
        </p>
      )}
    </Link>
  );
}

/**
 * Expanded "Your ranks" section: per-board cards with ▲▼ movement and
 * progress-to-overtake. Tap any card → /leaderboards. Includes a
 * dismissible XP & rewards guidance explainer.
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

  return (
    <section className="mx-5 mt-6">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
          <Trophy className="h-3.5 w-3.5 text-gold" /> Your ranks
        </h3>
        <Link to="/leaderboards" className="text-[11px] font-semibold text-emerald-glow">
          View all →
        </Link>
      </div>

      {ranks.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card/60 p-4 text-[12px] text-mist">
          Play a session, host one, or earn an MVP — your ranks appear here once
          the boards refresh.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {ranks.map((r) => (
            <RankCard
              key={`${r.board_type}-${r.period}-${r.scope_type}-${r.scope_value}`}
              r={r}
            />
          ))}
        </div>
      )}

      <div className="mt-3">
        <XpGuidanceCard storageId="profile-ranks" variant="inline" />
      </div>
    </section>
  );
}
