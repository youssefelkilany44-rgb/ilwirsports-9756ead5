import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { Crown, Medal, Trophy, Users, Flame, Star, ArrowUp, ArrowDown, Minus, Target } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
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
import { getLeaderboardSoftFlags } from "@/lib/session-arena.functions";
import { getMyStreak, type UserStreak } from "@/lib/user-streaks.functions";

import { cn } from "@/lib/utils";
import { asDisplayTier } from "@/components/identity/AvatarTier";
import { PlayerChip } from "@/components/identity/PlayerChip";

import { XpGuidanceCard } from "@/components/common/XpGuidanceCard";
import { LiveBadge } from "@/components/leaderboards/LiveBadge";
import { useMyTotalXp } from "@/hooks/use-my-total-xp";
import { useI18n } from "@/lib/i18n";
import { streakSentence } from "@/lib/streak-mechanic";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { pickIlwirQuote } from "@/lib/ilwir-quotes";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const BOARD_GUIDE: Record<string, { title: string; body: string }> = {
  xp: {
    title: "How to climb XP",
    body: "Every action adds XP — join, attend, host, win awards, pray, keep your streak. Hosting and check-ins move it fastest.",
  },
  sessions_hosted: {
    title: "How to climb Hosted",
    body: "Counts sessions you've HOSTED. Create one, run it, repeat. Hosts build the community — and this board.",
  },
  attendance: {
    title: "How to climb Attended",
    body: "Counts sessions you actually SHOWED UP TO (QR check-in at the venue). Reliability ranks here — no-shows don't.",
  },
  mvp: {
    title: "How to climb MVPs",
    body: "Counts MVP + all 6 awards you've WON (count, not XP) — MVP, Leadership, Workrate, Respect, Most Improved, Brotherhood. One legendary game or many — both climb.",
  },
  top_scorers: {
    title: "How to climb Top Scorers",
    body: "Goals / points / tries from FINALIZED Arena sessions, by sport. Filter by your sport above. Only counts when the host finalizes the game.",
  },
  top_assists: {
    title: "How to climb Top Assists",
    body: "Assists from FINALIZED Arena sessions, by sport. Pass first, climb fast — filter by your sport.",
  },
  top_run_scorers: {
    title: "How to climb Top Run Scorers (Cricket)",
    body: "Runs scored in FINALIZED cricket Arena sessions. Bat long, run hard, stay not-out.",
  },
  top_wicket_takers: {
    title: "How to climb Top Wicket Takers (Cricket)",
    body: "Wickets taken in FINALIZED cricket Arena sessions. Bowl tight lines, take the prize.",
  },
  streak: {
    title: "How to climb Streak",
    body: "Tracks consecutive calendar days with an attended or hosted session. Daily countdown expires at midnight local time. Pro carries 2 streak freezes per month to safeguard missed days.",
  },
  club: {
    title: "How to climb Club",
    body: "Your CLUB's total points. Recruit, host, attend together — climb together.",
  },
};

/**
 * S-Z05: single source for period/scope control visibility AND the sentence
 * describing it. `BoardGuide` copy and the render condition below read the
 * same function, so the two can never disagree again (the S-X16 class: copy
 * claiming TOTAL XP beside a Week / Month / All-time control).
 */
export function showsPeriodScopeControls(board: BoardType): boolean {
  return board !== "streak" && board !== "club";
}

export function periodScopeNote(board: BoardType): string {
  if (board === "club")
    return "Shown per-club, all-time — the period and scope filters stay hidden.";
  if (board === "streak") return "Streaks are all-time by nature — no period filter here.";
  return "Use the period and scope filters below to compare Week, Month, or All-time.";
}

function BoardGuide({ board }: { board: BoardType }) {
  const g = BOARD_GUIDE[board];
  if (!g) return null;
  return (
    <section
      className="rounded-2xl border border-emerald-glow/25 bg-gradient-to-br from-emerald-glow/10 to-transparent p-3"
      aria-label={g.title}
    >
      <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-glow">
        <DiamondIcon className="h-3 w-3" /> {g.title}
      </p>
      <p className="mt-1 text-[12px] leading-snug text-pearl">
        {g.body} {periodScopeNote(board)}
      </p>
      <p className="mt-1.5 text-[10.5px] leading-snug text-mist">
        Only PUBLIC profiles appear on these boards — make your profile public in Settings to rank.
      </p>
    </section>
  );
}

/**
 * Deterministic SSR-safe rotation seed for the quote strip.
 *
 * PHD5-001: this used to be `Math.random()`, which produced different text on
 * the server render and the first client render → React hydration error #418
 * on /leaderboards. The seed is now a UTC day bucket, so:
 *   - server and client always agree on first render (same UTC day),
 *   - the quote still rotates over time (one new quote per UTC day),
 *   - no per-render nondeterminism, no post-mount reflow, no layout shift.
 * UTC (not local) is required: a local-time bucket could differ between the
 * SSR worker's clock/timezone and the browser's.
 */
function quoteRotationSeed(now: Date = new Date()): number {
  const utcDay = Math.floor(now.getTime() / 86_400_000);
  return (((utcDay % 997) + 997) % 997) * 31 + 17;
}

export function IlwirQuoteStrip() {
  // Static on mount — no infinite loop, no transitions. Reduced-motion safe
  // by construction; the hook call documents the intent and guarantees no
  // future animation slips in without honouring the preference.
  const { reduced } = useMotionPreference();
  const [quote] = useState(() => pickIlwirQuote(quoteRotationSeed()));
  return (
    <p
      className="rounded-xl border border-gold/25 bg-card/40 px-3 py-2 text-center text-[12px] italic leading-snug text-pearl"
      aria-label="ILWIR quote"
      data-reduced-motion={reduced ? "true" : "false"}
    >
      <span className="text-gold">"</span>
      {quote}
      <span className="text-gold">"</span>
    </p>
  );
}

const BOARD_EMPTY: Record<string, { title: string; description: string }> = {
  xp: {
    title: "No public XP yet",
    description:
      "Earn XP by joining, attending, hosting or keeping a streak — and make your profile public in Settings to appear here.",
  },
  sessions_hosted: {
    title: "No public hosts yet",
    description:
      "Host a session and set your profile to public — you'll be the first on this board.",
  },
  attendance: {
    title: "No public attendance yet",
    description: "Scan the QR at a session to check in. Public profiles with check-ins rank here.",
  },
  mvp: {
    title: "No public awards yet",
    description:
      "Win MVP or any of the 6 awards in a finalized session — public profiles climb here.",
  },
  top_scorers: {
    title: "No public scorers yet",
    description: "Score in a finalized Arena session for this sport. Filter by your sport above.",
  },
  top_assists: {
    title: "No public assists yet",
    description: "Assist in a finalized Arena session for this sport. Pass first — climb fast.",
  },
  top_run_scorers: {
    title: "No public run scorers yet",
    description: "Score runs in a finalized cricket Arena session to land on this board.",
  },
  top_wicket_takers: {
    title: "No public wicket takers yet",
    description: "Take wickets in a finalized cricket Arena session to land on this board.",
  },
  streak: {
    title: "No public streaks yet",
    description:
      "Show up daily — 3, 7, 14, 30 days. Public profiles with active streaks rank here.",
  },
  club: {
    title: "No public club entries yet",
    description:
      "Recruit, host and attend with your club. Members with public profiles drive the points.",
  },
};

export const Route = createFileRoute("/leaderboards")({
  head: () => ({
    meta: [
      { title: "Leaderboards — ILWIR" },
      {
        name: "description",
        content: "See top players across XP, hosting, attendance, MVPs, streaks and clubs.",
      },
    ],
  }),
  component: LeaderboardsPage,
});

const BOARDS: { id: BoardType; label: string; icon: any; hint: string }[] = [
  { id: "xp", label: "XP", icon: Star, hint: "Total XP earned" },
  { id: "sessions_hosted", label: "Hosted", icon: Crown, hint: "Sessions hosted" },
  { id: "attendance", label: "Attended", icon: Users, hint: "Sessions attended" },
  { id: "mvp", label: "MVPs", icon: Trophy, hint: "MVP awards won" },
  {
    id: "top_scorers",
    label: "Top Scorers",
    icon: Target,
    hint: "Goals, points & tries across sports — filter by sport",
  },
  {
    id: "top_assists",
    label: "Top Assists",
    icon: DiamondIcon,
    hint: "Most assists across sessions — filter by sport",
  },
  {
    id: "top_run_scorers",
    label: "Top Run Scorers",
    icon: Target,
    hint: "Cricket — most runs scored",
  },
  {
    id: "top_wicket_takers",
    label: "Top Wicket Takers",
    icon: Trophy,
    hint: "Cricket — most wickets taken",
  },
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
  if (prev === rank)
    return <Minus className="size-3 text-muted-foreground" aria-label="no change" />;
  const diff = prev - rank;
  if (diff > 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-emerald-500 text-[10px] tabular-nums"
        aria-label={`up ${diff}`}
      >
        <ArrowUp className="size-3" />
        {diff}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-0.5 text-rose-500 text-[10px] tabular-nums"
      aria-label={`down ${-diff}`}
    >
      <ArrowDown className="size-3" />
      {-diff}
    </span>
  );
}

function rankBadge(rank: number) {
  if (rank === 1) return "text-yellow-400";
  if (rank === 2) return "text-zinc-300";
  if (rank === 3) return "text-amber-600";
  return "text-muted-foreground";
}

function Row({
  r,
  board,
  softFlag,
  streakData,
}: {
  r: LeaderboardRow;
  board: BoardType;
  softFlag?: { note?: string } | null;
  streakData?: UserStreak | null;
}) {
  const { t } = useI18n();
  const unit =
    board === "xp"
      ? "XP"
      : board === "streak"
        ? "d"
        : board === "mvp"
          ? "MVP"
          : board === "goals" || board === "top_scorers"
            ? "pts"
            : board === "assists" || board === "top_assists"
              ? "A"
              : board === "top_run_scorers"
                ? "R"
                : board === "top_wicket_takers"
                  ? "W"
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
      <PlayerChip
        userId={r.user_id}
        avatarUrl={r.avatar_url}
        displayName={r.display_name ?? "Player"}
        tier={asDisplayTier(r.display_tier)}
        verified={r.is_verified}
        size="md"
        subline={<Movement rank={r.rank} prev={r.prev_rank} />}
        className="flex-1 min-w-0"
      />
      {r.can_organize && (
        <span className="text-[10px] uppercase tracking-wider text-[#1DA1F2]/90 border border-[#1DA1F2]/40 rounded px-1.5 py-0.5 shrink-0">
          ILWIR Organizer
        </span>
      )}
      {r.is_self && (
        <span className="text-[10px] uppercase tracking-wider text-primary shrink-0">You</span>
      )}
      {softFlag && (
        <span
          title={softFlag.note ?? "Soft-flag recorded"}
          className="rounded-full border border-amber-400/40 px-1.5 py-0.5 text-[10px] text-amber-300 shrink-0"
          aria-label={`Soft-flag: ${softFlag.note ?? "recorded"}`}
        >
          ⚠︎
        </span>
      )}
      <div className="flex flex-col items-end shrink-0">
        <div className="text-sm tabular-nums font-semibold">
          {Math.round(r.score).toLocaleString()}{" "}
          <span className="text-muted-foreground font-normal">
            {unit === "pts"
              ? t("leaderboards.unit.points", { count: Math.round(r.score) })
              : unit}
          </span>
        </div>
        {board === "streak" && r.is_self && streakData && (
          <div className="mt-0.5 flex items-center gap-1 text-[9.5px]" data-testid="streak-row-mechanic">
            <span
              className={cn(
                "rounded-full px-1.5 py-0.2 font-mono font-semibold",
                streakData.is_active_today
                  ? "bg-emerald-500/15 text-emerald-glow border border-emerald-500/30"
                  : "bg-amber-500/20 text-amber-200 border border-amber-500/40 animate-pulse",
              )}
            >
              {streakData.is_active_today ? t("sk.secured") : `⏳ ${t("sk.hLeft", { h: streakData.hours_remaining })}`}
            </span>
            <span
              title={streakSentence(streakData.what_protects_msg, streakData.what_protects_it, t)}
              className="rounded-full bg-gold/10 px-1.5 py-0.2 text-gold border border-gold/20 font-mono"
            >
              🛡️ {streakData.freezes_available}/{streakData.freeze_cap}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

const LB_PREFS_KEY = "ilwir:leaderboards-prefs:v1";
type LbPrefs = {
  board: BoardType;
  period: Period;
  scopeType: ScopeType;
  scopeValue: string;
  friendsView: boolean;
};
function loadLbPrefs(): Partial<LbPrefs> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(LB_PREFS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function LeaderboardsPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const initial = loadLbPrefs();
  const [board, setBoard] = useState<BoardType>(initial.board ?? "xp");
  const [period, setPeriod] = useState<Period>(initial.period ?? "weekly");
  const [scopeType, setScopeType] = useState<ScopeType>(initial.scopeType ?? "global");
  const [scopeValue, setScopeValue] = useState<string>(initial.scopeValue ?? "all");
  const [friendsView, setFriendsView] = useState(initial.friendsView ?? false);
  const [visibleCount, setVisibleCount] = useState(10);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        LB_PREFS_KEY,
        JSON.stringify({ board, period, scopeType, scopeValue, friendsView }),
      );
    } catch {
      /* quota — ignore */
    }
  }, [board, period, scopeType, scopeValue, friendsView]);

  const optsFn = useServerFn(getLeaderboardFilterOptions);
  const boardFn = useServerFn(getLeaderboard);
  const friendsFn = useServerFn(getFriendsLeaderboard);
  const streakFn = useServerFn(getMyStreak);

  const streakQ = useQuery({
    queryKey: ["user-streak", user?.id],
    queryFn: () => streakFn({}),
    enabled: !!user && board === "streak",
    staleTime: 60_000,
  });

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
    queryKey: [
      "leaderboard",
      board,
      period,
      effectiveScope.scopeType,
      effectiveScope.scopeValue,
      friendsView,
      user?.id,
    ],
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

  const { totalXp: liveSelfXp } = useMyTotalXp();
  // Live self override: between 5-min snapshot refreshes, recompute the
  // signed-in user's own all-time XP score so their row never lags.
  const rows: LeaderboardRow[] = useMemo(() => {
    const base = data?.rows ?? [];
    if (board !== "xp" || period !== "all_time" || !user || liveSelfXp == null) return base;
    return base.map((r) => (r.is_self ? { ...r, score: liveSelfXp } : r));
  }, [data?.rows, board, period, user, liveSelfXp]);
  const liveSelfRow: LeaderboardRow | null = useMemo(() => {
    if (!data?.selfRow) return null;
    if (board !== "xp" || period !== "all_time" || liveSelfXp == null) return data.selfRow;
    return { ...data.selfRow, score: liveSelfXp };
  }, [data?.selfRow, board, period, liveSelfXp]);
  const visible = rows.slice(0, visibleCount);
  const showSelfPin = liveSelfRow && !visible.some((r) => r.is_self);

  const flagsFn = useServerFn(getLeaderboardSoftFlags);
  const isScorerBoard =
    board === "top_scorers" ||
    board === "top_assists" ||
    board === "top_run_scorers" ||
    board === "top_wicket_takers";
  const { data: flagsData } = useQuery({
    queryKey: ["lb-soft-flags", scopeType === "sport" ? scopeValue : null],
    queryFn: () => flagsFn({ data: { sport: scopeType === "sport" ? scopeValue : null } }),
    enabled: isScorerBoard,
    staleTime: 5 * 60_000,
  });
  const flagMap: Record<string, any> = flagsData?.detail ?? {};

  // Hide Club board entirely if user has no clubs
  const boardList = useMemo(
    () => (opts?.myClubs?.length ? BOARDS : BOARDS.filter((b) => b.id !== "club")),
    [opts],
  );

  return (
    <div className="min-h-screen bg-background pb-32">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <BackButton fallbackTo="/" />
          <h1 className="text-base font-semibold">Leaderboards</h1>
          <div className="ml-auto">
            <LiveBadge />
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-4 space-y-4">
        <IlwirQuoteStrip />
        <XpGuidanceCard storageId="leaderboards" variant="inline" />
        <BoardGuide board={board} />
        {/* Board picker */}

        <div
          role="tablist"
          aria-label="Leaderboard categories"
          className="flex gap-2 overflow-x-auto -mx-4 px-4 scrollbar-hide"
        >
          {boardList.map((b) => {
            const Icon = b.icon;
            const active = board === b.id;
            return (
              <button
                key={b.id}
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setBoard(b.id);
                  setVisibleCount(10);
                  if (b.id === "streak" || b.id === "club") setPeriod("all_time");
                }}
                className={cn(
                  "flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium min-h-[44px]",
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
              "rounded-full px-3 py-1 text-xs font-medium min-h-[44px] inline-flex items-center",
              !friendsView
                ? "bg-primary text-primary-foreground"
                : "bg-card border border-border text-muted-foreground",
            )}
          >
            Global
          </button>
          <button
            onClick={() => setFriendsView(true)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium min-h-[44px] inline-flex items-center",
              friendsView
                ? "bg-primary text-primary-foreground"
                : "bg-card border border-border text-muted-foreground",
            )}
          >
            Friends
          </button>
        </div>

        {/* Period + scope (hidden when friends/streak/club) */}
        {showsPeriodScopeControls(board) && (
          <div className="space-y-2">
            <div className="flex gap-2">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id)}
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 text-xs font-medium min-h-[44px] inline-flex items-center justify-center",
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
                aria-label={t("leaderboards.scopeFilter")}
                value={
                  scopeType === "city"
                    ? `city:${scopeValue}`
                    : scopeType === "sport"
                      ? `sport:${scopeValue}`
                      : "global"
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "global") {
                    setScopeType("global");
                    setScopeValue("all");
                  } else if (v.startsWith("city:")) {
                    setScopeType("city");
                    setScopeValue(v.slice(5));
                  } else if (v.startsWith("sport:")) {
                    setScopeType("sport");
                    setScopeValue(v.slice(6));
                  }
                }}
                className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm min-h-[44px]"
              >
                <option value="global">Global</option>
                {opts?.cities && opts.cities.length > 0 && (
                  <optgroup label="City">
                    {opts.cities.map((c) => (
                      <option key={c} value={`city:${c}`}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                )}
                {opts?.sports && opts.sports.length > 0 && (
                  <optgroup label="Sport">
                    {opts.sports.map((s) => (
                      <option key={s.id} value={`sport:${s.id}`}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>
        )}

        {/* List */}
        <div className="space-y-2 max-w-[calc(100%-4.75rem)] sm:max-w-full" data-testid="leaderboard-card-list">
          {isLoading && (
            <div className="space-y-2" aria-busy="true" aria-label="Loading leaderboard">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-xl border border-border/50 bg-card/40 p-3"
                >
                  <div className="h-4 w-5 rounded bg-white/[0.06]" />
                  <div className="h-9 w-9 rounded-full bg-white/[0.06]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-2/3 rounded bg-white/[0.06]" />
                    <div className="h-2 w-1/3 rounded bg-white/[0.04]" />
                  </div>
                  <div className="h-3 w-12 rounded bg-white/[0.06]" />
                </div>
              ))}
            </div>
          )}
          {!isLoading && isError && (
            <ErrorState
              title="Couldn't load leaderboard"
              description="Check your connection and try again."
              action={
                <button
                  onClick={() => refetch()}
                  className="rounded-full border border-border bg-card px-4 py-1.5 text-xs text-pearl"
                >
                  Retry
                </button>
              }
            />
          )}
          {!isLoading && !isError && board === "club" && !opts?.myClubs?.length && (
            <EmptyState
              icon={Medal}
              title="Join a club to compete"
              description="Club boards rank your crews against each other."
              action={
                <Link
                  to="/clubs"
                  className="rounded-full bg-emerald-glow px-4 py-2 text-xs font-semibold text-[#06090a]"
                >
                  Explore clubs
                </Link>
              }
            />
          )}
          {!isLoading && !isError && rows.length === 0 && board !== "club" && (
            <EmptyState
              icon={Trophy}
              title={BOARD_EMPTY[board]?.title ?? "No entries yet"}
              description={
                BOARD_EMPTY[board]?.description ??
                "Be the first on this board — play a session to get on the ladder."
              }
              action={
                <Link
                  to="/sessions"
                  className="rounded-full bg-emerald-glow px-4 py-2 text-xs font-semibold text-[#06090a]"
                >
                  Find a session
                </Link>
              }
            />
          )}
          {!isError &&
            visible.map((r) => (
              <Row
                key={r.user_id}
                r={r}
                board={board}
                softFlag={isScorerBoard ? flagMap[r.user_id] : null}
                streakData={board === "streak" && r.is_self ? streakQ.data : undefined}
              />
            ))}

          {rows.length > visibleCount && (
            <button
              onClick={() => setVisibleCount((n) => Math.min(n + 20, 100))}
              className="w-full rounded-xl border border-border bg-card py-2.5 text-sm text-muted-foreground hover:text-foreground"
            >
              Show more
            </button>
          )}
        </div>

        {/* XP-tab Loop mount — distinct storageId so dismiss is independent */}
        {board === "xp" && <XpGuidanceCard storageId="xp-board-loop" variant="inline" />}

        {/* Self pin */}
        {showSelfPin && liveSelfRow && (
          <div
            className="sticky bottom-20 z-20 pt-2 max-w-[calc(100%-4.75rem)] sm:max-w-full"
            data-testid="leaderboard-self-pin"
          >
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 px-1">
              Your rank
            </div>
            <Row
              r={liveSelfRow}
              board={board}
              softFlag={isScorerBoard ? flagMap[liveSelfRow.user_id] : null}
              streakData={board === "streak" ? streakQ.data : undefined}
            />
          </div>
        )}
      </main>
    </div>
  );
}
