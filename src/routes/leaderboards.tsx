import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { ArrowLeft, Crown, Medal, Trophy, Users, Flame, Star, ArrowUp, ArrowDown, Minus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  getLeaderboard,
  getFriendsLeaderboard,
  getLeaderboardFilterOptions,
  type BoardType,
  type Period,
  type ScopeType,
  type LeaderboardRow,
} from "@/lib/leaderboards.functions";
import { cn } from "@/lib/utils";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { TierName } from "@/components/identity/TierName";
import { XpGuidanceCard } from "@/components/common/XpGuidanceCard";
import { LiveBadge } from "@/components/leaderboards/LiveBadge";
import { useMyTotalXp } from "@/hooks/use-my-total-xp";

export const Route = createFileRoute("/leaderboards")({
  head: () => ({
    meta: [
      { title: "Leaderboards — ILWIR" },
      { name: "description", content: "See top players across XP, hosting, attendance, MVPs, streaks and clubs." },
    ],
  }),
  component: LeaderboardsPage,
});

const BOARDS: { id: BoardType; label: string; icon: any; hint: string }[] = [
  { id: "xp", label: "XP", icon: Star, hint: "Total XP earned" },
  { id: "sessions_hosted", label: "Hosted", icon: Crown, hint: "Sessions hosted" },
  { id: "attendance", label: "Attended", icon: Users, hint: "Sessions attended" },
  { id: "mvp", label: "MVPs", icon: Trophy, hint: "MVP awards won" },
  { id: "streak", label: "Streak", icon: Flame, hint: "Current streak" },
  { id: "club", label: "Club", icon: Medal, hint: "Your club rankings" },
];

const PERIODS: { id: Period; label: string }[] = [
  { id: "weekly", label: "Week" },
  { id: "monthly", label: "Month" },
  { id: "all_time", label: "All-time" },
];


function Movement({ rank, prev }: { rank: number; prev: number | null }) {
  if (prev == null) return <Minus className="size-3 text-muted-foreground" aria-label="new" />;
  if (prev === rank) return <Minus className="size-3 text-muted-foreground" aria-label="no change" />;
  const diff = prev - rank;
  if (diff > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-emerald-500 text-[10px] tabular-nums" aria-label={`up ${diff}`}>
        <ArrowUp className="size-3" />{diff}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-rose-500 text-[10px] tabular-nums" aria-label={`down ${-diff}`}>
      <ArrowDown className="size-3" />{-diff}
    </span>
  );
}

function rankBadge(rank: number) {
  if (rank === 1) return "text-yellow-400";
  if (rank === 2) return "text-zinc-300";
  if (rank === 3) return "text-amber-600";
  return "text-muted-foreground";
}

function Row({ r, board }: { r: LeaderboardRow; board: BoardType }) {
  const unit =
    board === "xp" ? "XP"
    : board === "streak" ? "d"
    : board === "mvp" ? "MVP"
    : "";
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border border-border/50 bg-card/60 p-3",
        r.is_self && "ring-1 ring-primary/60 bg-primary/5",
      )}
    >
      <div className={cn("w-7 text-center text-sm font-bold tabular-nums", rankBadge(r.rank))}>
        {r.rank}
      </div>
      <AvatarTier userId={r.user_id} avatarUrl={r.avatar_url} displayName={r.display_name ?? "Player"} tier={asDisplayTier(r.display_tier)} size={36} />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate flex items-center gap-2 flex-wrap">
          <TierName name={r.display_name ?? "Player"} tier={r.display_tier} fallbackColor="text-pearl" verified={r.is_verified} />
          {r.can_organize && (
            <span className="text-[10px] uppercase tracking-wider text-[#1DA1F2]/90 border border-[#1DA1F2]/40 rounded px-1.5 py-0.5">
              ILWIR Organizer
            </span>
          )}
          {r.is_self && <span className="text-[10px] uppercase tracking-wider text-primary">You</span>}
        </div>
        <div className="text-[11px] text-muted-foreground">
          <Movement rank={r.rank} prev={r.prev_rank} />
        </div>
      </div>
      <div className="text-sm tabular-nums font-semibold">
        {Math.round(r.score).toLocaleString()} <span className="text-muted-foreground font-normal">{unit}</span>
      </div>
    </div>
  );
}

function LeaderboardsPage() {
  const { user } = useAuth();
  const [board, setBoard] = useState<BoardType>("xp");
  const [period, setPeriod] = useState<Period>("weekly");
  const [scopeType, setScopeType] = useState<ScopeType>("global");
  const [scopeValue, setScopeValue] = useState<string>("all");
  const [friendsView, setFriendsView] = useState(false);
  const [visibleCount, setVisibleCount] = useState(10);

  const optsFn = useServerFn(getLeaderboardFilterOptions);
  const boardFn = useServerFn(getLeaderboard);
  const friendsFn = useServerFn(getFriendsLeaderboard);

  const { data: opts } = useQuery({
    queryKey: ["leaderboard-options", user?.id],
    queryFn: () => optsFn({}),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  // For Club board, auto-pick first club
  const effectiveScope = useMemo(() => {
    if (board === "club") {
      const cid = opts?.myClubs?.[0]?.id;
      return { scopeType: "club" as ScopeType, scopeValue: cid ?? "none" };
    }
    return { scopeType, scopeValue };
  }, [board, scopeType, scopeValue, opts]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["leaderboard", board, period, effectiveScope.scopeType, effectiveScope.scopeValue, friendsView, user?.id],
    queryFn: () =>
      friendsView
        ? friendsFn({
            data: {
              board,
              period,
              scopeType: effectiveScope.scopeType,
              scopeValue: effectiveScope.scopeValue,
            },
          })
        : boardFn({
            data: {
              board,
              period,
              scopeType: effectiveScope.scopeType,
              scopeValue: effectiveScope.scopeValue,
            },
          }),
    enabled: !!user && (board !== "club" || !!opts?.myClubs?.length),
    staleTime: 60_000,
  });

  const liveSelfXp = useMyTotalXp();
  // Live self override: between 5-min snapshot refreshes, recompute the
  // signed-in user's own XP score client-side so their row never lags.
  const rows: LeaderboardRow[] = useMemo(() => {
    const base = data?.rows ?? [];
    if (board !== "xp" || !user) return base;
    return base.map((r) =>
      r.is_self ? { ...r, score: Math.max(r.score, liveSelfXp) } : r,
    );
  }, [data?.rows, board, user, liveSelfXp]);
  const liveSelfRow: LeaderboardRow | null = useMemo(() => {
    if (!data?.selfRow) return null;
    if (board !== "xp") return data.selfRow;
    return { ...data.selfRow, score: Math.max(data.selfRow.score, liveSelfXp) };
  }, [data?.selfRow, board, liveSelfXp]);
  const visible = rows.slice(0, visibleCount);
  const showSelfPin = liveSelfRow && !visible.some((r) => r.is_self);

  // Hide Club board entirely if user has no clubs
  const boardList = useMemo(
    () => (opts?.myClubs?.length ? BOARDS : BOARDS.filter((b) => b.id !== "club")),
    [opts],
  );

  return (
    <div className="min-h-screen bg-background pb-32">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/" className="p-1 -ml-1" aria-label="Back">
            <ArrowLeft className="size-5" />
          </Link>
          <h1 className="text-base font-semibold">Leaderboards</h1>
          <div className="ml-auto">
            <LiveBadge />
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-4 space-y-4">
        <XpGuidanceCard storageId="leaderboards" variant="inline" />
        {/* Board picker */}

        <div className="flex gap-2 overflow-x-auto -mx-4 px-4 scrollbar-hide">
          {boardList.map((b) => {
            const Icon = b.icon;
            const active = board === b.id;
            return (
              <button
                key={b.id}
                onClick={() => {
                  setBoard(b.id);
                  setVisibleCount(10);
                  if (b.id === "streak" || b.id === "club") setPeriod("all_time");
                }}
                className={cn(
                  "flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" />
                {b.label}
              </button>
            );
          })}
        </div>

        {/* Friends toggle */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFriendsView(false)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium",
              !friendsView ? "bg-primary text-primary-foreground" : "bg-card border border-border text-muted-foreground",
            )}
          >
            Global
          </button>
          <button
            onClick={() => setFriendsView(true)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium",
              friendsView ? "bg-primary text-primary-foreground" : "bg-card border border-border text-muted-foreground",
            )}
          >
            Friends
          </button>
        </div>

        {/* Period + scope (hidden when friends/streak/club) */}
        {board !== "streak" && board !== "club" && (
          <div className="space-y-2">
            <div className="flex gap-2">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id)}
                  className={cn(
                    "flex-1 rounded-full px-3 py-1.5 text-xs font-medium",
                    period === p.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-card border border-border text-muted-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <select
                value={scopeType === "city" ? `city:${scopeValue}` : scopeType === "sport" ? `sport:${scopeValue}` : "global"}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "global") { setScopeType("global"); setScopeValue("all"); }
                  else if (v.startsWith("city:")) { setScopeType("city"); setScopeValue(v.slice(5)); }
                  else if (v.startsWith("sport:")) { setScopeType("sport"); setScopeValue(v.slice(6)); }
                }}
                className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm"
              >
                <option value="global">Global</option>
                {opts?.cities && opts.cities.length > 0 && (
                  <optgroup label="City">
                    {opts.cities.map((c) => (
                      <option key={c} value={`city:${c}`}>{c}</option>
                    ))}
                  </optgroup>
                )}
                {opts?.sports && opts.sports.length > 0 && (
                  <optgroup label="Sport">
                    {opts.sports.map((s) => (
                      <option key={s.id} value={`sport:${s.id}`}>{s.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>
        )}

        {/* List */}
        <div className="space-y-2">
          {isLoading && (
            <div className="text-sm text-muted-foreground py-8 text-center">Loading…</div>
          )}
          {!isLoading && board === "club" && !opts?.myClubs?.length && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Join a club to see club rankings.
            </div>
          )}
          {!isLoading && rows.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              No entries yet for this board.
            </div>
          )}
          {visible.map((r) => <Row key={r.user_id} r={r} board={board} />)}

          {rows.length > visibleCount && (
            <button
              onClick={() => setVisibleCount((n) => Math.min(n + 20, 100))}
              className="w-full rounded-xl border border-border bg-card py-2.5 text-sm text-muted-foreground hover:text-foreground"
            >
              Show more
            </button>
          )}
        </div>

        {/* Self pin */}
        {showSelfPin && liveSelfRow && (
          <div className="sticky bottom-20 z-20 pt-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 px-1">Your rank</div>
            <Row r={liveSelfRow} board={board} />
          </div>
        )}
      </main>
    </div>
  );
}
