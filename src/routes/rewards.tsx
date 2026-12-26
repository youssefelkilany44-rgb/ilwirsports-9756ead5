import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Gift, Lock, Check, Copy, Trophy, History, Clock, AlertTriangle, ArrowUpDown, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getRewards, checkRewardExpiryAlerts } from "@/lib/profile.functions";
import { cn } from "@/lib/utils";
import { formatCountdown, computeCountdown } from "@/lib/countdown";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { PowerUpRail } from "@/components/store/PowerUpRail";
import { useStorefrontHome } from "@/components/store/useStorefrontData";
// Recharts (~400 KB) lives only inside this below-the-fold chart. Lazy-load it
// so the rewards route's initial chunk stays lean — the chart streams in after
// the reward tiles paint, behind a matched skeleton (never a layout jump).
const EtaAccuracyChart = lazy(() =>
  import("@/components/rewards/EtaAccuracyChart").then((m) => ({ default: m.EtaAccuracyChart })),
);
import { EtaToastSettings } from "@/components/rewards/EtaToastSettings";
import { MotionPreferenceSettings } from "@/components/settings/MotionPreferenceSettings";
import { RewardsIntelligencePanel } from "@/components/rewards/RewardsIntelligencePanel";
import { RewardsLoadError } from "@/components/rewards/RewardsLoadError";
import { haptic, milestoneHaptic } from "@/lib/haptics";
import { track, trackOnce } from "@/lib/analytics";
import { ScratchReveal } from "@/components/rewards/ScratchReveal";
import { LockTile } from "@/components/rewards/LockTile";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { xpRequiredForLevel } from "@/lib/xp-utils";

function useNowTick(intervalMs = 30_000): [number, () => void] {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  const refresh = useCallback(() => setNow(Date.now()), []);
  return [now, refresh];
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export const Route = createFileRoute("/rewards")({
  head: () => ({ meta: [{ title: "Rewards — ILWIR" }] }),
  component: RewardsPage,
});

function RewardsPage() {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const { data: storeHome } = useStorefrontHome("live");
  const powerUps = useMemo(
    () =>
      (storeHome?.products ?? []).filter(
        (p) =>
          p.product_kind === "power_up" ||
          !!(p.metadata as Record<string, unknown> | null)?.power_up,
      ),
    [storeHome?.products],
  );
  const fn = useServerFn(getRewards);
  const alertFn = useServerFn(checkRewardExpiryAlerts);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["rewards", user?.id],
    queryFn: () => fn({}),
    enabled: !!user,
    staleTime: 30_000,
  });

  // Fire in-app expiry alerts (server dedupes per day).
  useEffect(() => {
    if (!user) return;
    alertFn({}).catch(() => {});
  }, [user, alertFn]);

  const [sortMode, setSortMode] = useState<"default" | "expiry">("default");
  const sortedRewards = useMemo(() => {
    const list = data?.rewards ?? [];
    if (sortMode !== "expiry") return list;
    return [...list].sort((a: any, b: any) => {
      const score = (r: any) => {
        if (!r.unlocked) return Number.POSITIVE_INFINITY;
        if (!r.expiresAt) return Number.POSITIVE_INFINITY - 1;
        const t = new Date(r.expiresAt).getTime();
        return r.expired ? Number.POSITIVE_INFINITY - 2 : t;
      };
      return score(a) - score(b);
    });
  }, [data, sortMode]);

  // Shared clock so every countdown ticks together and the manual refresh works for all of them.
  const [now, refreshNow] = useNowTick();

  // aria-live announcements when an unlocked code crosses into "expired".
  const seenExpiredRef = useRef<Set<string>>(new Set());
  const [announcement, setAnnouncement] = useState<string>("");
  useEffect(() => {
    const items: Array<{
      code: string;
      label: string;
      percent: number;
      expiresAt?: string | null;
      unlocked: boolean;
    }> = data?.rewards ?? [];
    const newlyExpired: string[] = [];
    for (const r of items) {
      if (!r.unlocked || !r.expiresAt) continue;
      const { expired } = computeCountdown(r.expiresAt, now);
      if (expired && !seenExpiredRef.current.has(r.code)) {
        seenExpiredRef.current.add(r.code);
        newlyExpired.push(`${r.percent}% off ${r.label} (${r.code})`);
      }
    }
    if (newlyExpired.length === 1) {
      setAnnouncement(`Reward expired: ${newlyExpired[0]}. The countdown reached zero.`);
    } else if (newlyExpired.length > 1) {
      setAnnouncement(`${newlyExpired.length} rewards just expired: ${newlyExpired.join(", ")}.`);
    }
  }, [data, now]);

  // Fire once-per-browser unlock_view for each unlocked reward code.
  useEffect(() => {
    const items: any[] = data?.rewards ?? [];
    for (const r of items) {
      if (r.unlocked && !r.expired) {
        trackOnce(`rewards_unlock_view:${r.code}`, "rewards_unlock_view", {
          code: r.code,
          percent: r.percent,
          level: r.level,
        });
      }
    }
  }, [data]);

  // One-time bootstrap: any code unlocked before the scratch-reveal feature
  // shipped is considered "already seen" — we never want to retroactively
  // cover historical codes. Subsequent unlocks (no localStorage key yet)
  // will render under the foil.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const flagKey = "ilwir.reward.revealed.__bootstrapped";
    try {
      if (window.localStorage.getItem(flagKey) === "1") return;
      const items: any[] = data?.rewards ?? [];
      if (!items.length) return;
      for (const r of items) {
        if (r.unlocked) {
          window.localStorage.setItem(`ilwir.reward.revealed.${r.code}`, "1");
        }
      }
      window.localStorage.setItem(flagKey, "1");
    } catch {
      /* ignore quota */
    }
  }, [data]);

  const reducedMotion = useReducedMotion();
  const [highlightCode, setHighlightCode] = useState<string | null>(null);
  const jumpToHistory = (code: string) => {
    const el = document.getElementById(`history-${code}`);
    if (!el) {
      toast.message("No history entry yet for this code");
      return;
    }
    el.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    setHighlightCode(code);
    // Non-animated highlight stays a bit longer so reduced-motion users still notice it.
    const ms = reducedMotion ? 3500 : 1700;
    window.setTimeout(() => setHighlightCode((c) => (c === code ? null : c)), ms);
  };

  const pct = data ? Math.min(100, Math.round((data.xpIntoLevel / data.xpForNext) * 100)) : 0;
  const next = data?.next;
  const xpToNextReward = next && data ? Math.max(0, xpRequiredForLevel(next.level) - data.xp) : 0;

  return (
    <div
      className="mx-auto w-full max-w-screen-sm px-5 pt-5"
      style={{ paddingBottom: "calc(var(--bottom-nav-h) + var(--kb-inset, 0px) + 1.5rem)" }}
    >
      <MembershipInlineBanner
        className="mb-4"
        eyebrow="Earn more"
        title="Pro earns 1.5× XP · extra streak freezes"
        subtitle="Climb faster · Protect your streak · Members-only missions"
      />

      <div className="mb-4 flex items-center gap-3">
        <BackButton fallbackTo="/profile" />
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-mist">ILWIR</p>
          <h1 className="font-display text-2xl font-bold text-pearl">Rewards</h1>
        </div>
      </div>

      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[28px] border border-border/70 bg-card/70 p-5 backdrop-blur-md shadow-depth-2"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-1 opacity-25"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, color-mix(in oklab, var(--gold) 45%, transparent) 60deg, transparent 140deg)",
          }}
        />
        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-mist">Your tier</p>
            <p
              className={cn(
                "mt-1 bg-gradient-to-r bg-clip-text font-display text-3xl font-bold text-transparent",
                data?.tier.grad ?? "from-emerald-400 to-emerald-300",
              )}
            >
              {data?.tier.name ?? "—"}
            </p>
            <p className="mt-1 text-[11px] text-mist">
              Level {data?.level ?? "—"} · {data?.xp ?? 0} XP earned
            </p>
          </div>
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-gold shadow-elegant">
            <Trophy className="h-6 w-6 text-onyx" />
          </div>
        </div>

        <div className="relative mt-4">
          <div className="h-3 overflow-hidden rounded-full border border-border/60 bg-background/60">
            <motion.div
              className="h-full rounded-full"
              style={{
                background:
                  "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow), var(--gold))",
              }}
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          {next && (
            <p className="mt-2 text-[11px] text-mist">
              <span className="text-emerald-glow font-semibold">{xpToNextReward} XP</span> to unlock{" "}
              <span className="text-pearl font-semibold">
                {next.percent}% off — {next.label}
              </span>
            </p>
          )}
          {!next && data && (
            <p className="mt-2 text-[11px] text-gold">
              All rewards unlocked. Legend status confirmed.
            </p>
          )}
        </div>
      </motion.div>

      <PersonalMotivation surface="rewards" className="mt-4" />

      <RewardsIntelligencePanel />

      <Suspense
        fallback={
          <div className="relative mt-8 h-72 overflow-hidden rounded-3xl border border-border bg-card/70">
            <div
              className="absolute inset-0 animate-pulse"
              style={{
                background:
                  "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 8%, transparent) 50%, transparent 70%)",
              }}
            />
          </div>
        }
      >
        <EtaAccuracyChart />
      </Suspense>
      <EtaToastSettings />
      <MotionPreferenceSettings />

      {/* aria-live region announces newly-expired rewards to screen readers. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* XP Power-Ups — moved here from the store (owner decision 26 Dec 2026) */}
      {powerUps.length > 0 && (
        <div className="-mx-5">
          <PowerUpRail products={powerUps} source="live" mode="real" />
        </div>
      )}

      {/* Reward grid */}
      <div className="mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-pearl">Discount unlocks</h2>
          <p className="mt-1 text-[12px] text-mist">
            Apply at checkout in the ILWIR Store. Tap a code to jump to history.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              refreshNow();
              toast.success("Countdowns refreshed");
            }}
            className="flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist transition hover:text-pearl"
            aria-label="Refresh countdowns now"
            title="Force-refresh all reward countdowns"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setSortMode((m) => (m === "default" ? "expiry" : "default"))}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] transition",
              sortMode === "expiry"
                ? "border-gold/50 bg-gold/15 text-gold"
                : "border-border bg-card/60 text-mist hover:text-pearl",
            )}
            aria-label="Toggle sort"
          >
            <ArrowUpDown className="h-3 w-3" />
            {sortMode === "expiry" ? "Soonest expiry" : "Default order"}
          </button>
        </div>
      </div>

      {isError && <RewardsLoadError stale={!!data} onRetry={() => void refetch()} />}

      <div className="mt-3 space-y-3">
        {isLoading && (
          <div className="h-24 animate-pulse rounded-2xl border border-border bg-card/50" />
        )}
        {sortedRewards.map((r) => (
          <RewardRow key={r.code} reward={r} now={now} onJump={jumpToHistory} />
        ))}
      </div>

      {/* History */}
      <h2 className="mt-8 flex items-center gap-2 font-display text-lg font-bold text-pearl">
        <History className="h-4 w-4 text-emerald-glow" /> Unlock history
      </h2>
      <p className="mt-1 text-[12px] text-mist">When each tier was activated for you.</p>
      <div className="mt-3 overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur-xl">
        {(data?.history?.length ?? 0) === 0 ? (
          <div className="px-5 py-8 text-center text-[12px] text-mist">
            No tiers unlocked yet — earn XP to activate your first discount.
          </div>
        ) : (
          <HistoryList
            items={data?.history ?? []}
            highlightCode={highlightCode}
            now={now}
            reducedMotion={!!reducedMotion}
          />
        )}
      </div>

      <Link
        to="/store"
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-emerald px-4 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-onyx shadow-emerald-soft"
      >
        <DiamondIcon className="h-4 w-4" /> Visit Store
      </Link>
      <Link
        to="/play"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-core/40 bg-emerald-core/10 px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/20"
      >
        Open Play Hub
      </Link>
    </div>
  );
}

function RewardRow({
  reward,
  now,
  onJump,
}: {
  reward: {
    code: string;
    percent: number;
    label: string;
    level: number;
    unlocked: boolean;
    levelsAway: number;
    expiresAt?: string | null;
    expired?: boolean;
  };
  now: number;
  onJump?: (code: string) => void;
}) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reward.code);
      milestoneHaptic([8, 30, 14, 30, 18]);
      track("rewards_coupon_redeem", {
        code: reward.code,
        percent: reward.percent,
        level: reward.level,
      });
      toast.success(`${reward.code} copied to clipboard`);
    } catch {
      haptic([20, 40, 20]);
      track("rewards_coupon_redeem_failed", { code: reward.code });
      toast.error("Could not copy");
    }
  };

  const exp = reward.expiresAt ? new Date(reward.expiresAt) : null;
  const { msLeft, expiringSoon } = computeCountdown(reward.expiresAt, now);
  const expired = !!reward.expired || (exp ? msLeft <= 0 : false);
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border p-4 backdrop-blur-xl transition",
        reward.unlocked && !expired
          ? expiringSoon
            ? "border-destructive/60 bg-card/70 shadow-[0_0_24px_-6px_var(--destructive)]"
            : "border-[var(--border-active-gold)] bg-card/70 glow-gold-sm"
          : "border-border bg-card/40 opacity-80",
      )}
    >
      {expiringSoon && (
        <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full border border-destructive/50 bg-destructive/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-destructive animate-pulse">
          <AlertTriangle className="h-3 w-3" /> Expiring soon
        </div>
      )}
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "grid h-12 w-12 place-items-center rounded-xl",
            reward.unlocked && !expired ? "bg-gradient-gold" : "bg-card border border-border",
          )}
        >
          {reward.unlocked ? (
            <Gift className={cn("h-5 w-5", expired ? "text-mist" : "text-onyx")} />
          ) : (
            <Lock className="h-4 w-4 text-mist" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p
            className={cn(
              "font-display text-base font-bold",
              reward.unlocked && !expired ? "text-pearl" : "text-mist",
            )}
          >
            {reward.percent}% off · {reward.label}
          </p>
          <p className="text-[11px] text-mist">
            {reward.unlocked
              ? `Code unlocked at Lv ${reward.level}`
              : `Reach Lv ${reward.level} (${reward.levelsAway} to go)`}
          </p>
        </div>
        {reward.unlocked ? (
          <ScratchReveal code={reward.code} label={reward.label}>
            <button
              type="button"
              onClick={() => {
                copy();
                onJump?.(reward.code);
              }}
              disabled={expired}
              aria-label={`Copy code ${reward.code} and jump to history`}
              title="Copy code · jump to history"
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-widest transition",
                expired
                  ? "border-border text-mist line-through opacity-60"
                  : "border-gold/40 bg-gold/10 text-gold hover:bg-gold/20",
              )}
            >
              {reward.code} <Copy className="h-3 w-3" />
            </button>
          </ScratchReveal>
        ) : (
          <LockTile level={reward.level} />
        )}
      </div>
      {reward.unlocked && exp && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2">
          <span
            className={cn(
              "flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em]",
              expired
                ? "text-destructive"
                : expiringSoon
                  ? "text-destructive"
                  : "text-emerald-glow",
            )}
          >
            <Clock className="h-3 w-3" />
            {expired ? "Expired" : "Time left"}
          </span>
          <span
            className={cn(
              "font-mono text-sm font-bold tabular-nums",
              expired ? "text-mist line-through" : expiringSoon ? "text-destructive" : "text-pearl",
            )}
          >
            {expired
              ? exp.toLocaleDateString(undefined, { day: "numeric", month: "short" })
              : formatCountdown(msLeft)}
          </span>
        </div>
      )}
      {reward.unlocked && !exp && (
        <div className="mt-2 flex items-center gap-1 text-[10px] uppercase tracking-[0.22em] text-emerald-glow">
          <Check className="h-3 w-3" /> Active · No expiry
        </div>
      )}
      {reward.unlocked && !expired && (
        <Link
          to="/checkout"
          search={{ order_id: undefined }}
          className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:text-emerald-400"
        >
          Use at checkout →
        </Link>
      )}
    </div>
  );
}

function HistoryList({
  items,
  highlightCode,
  now,
  reducedMotion,
}: {
  items: any[];
  highlightCode?: string | null;
  now: number;
  reducedMotion?: boolean;
}) {
  return (
    <ol className="relative divide-y divide-border/60">
      {items.map((h: any) => {
        const { msLeft, expired, expiringSoon } = computeCountdown(h.expires_at, now);
        const isHighlighted = highlightCode === h.reward_code;
        return (
          <li
            key={h.reward_code}
            id={`history-${h.reward_code}`}
            aria-current={isHighlighted ? "true" : undefined}
            className={cn(
              "flex items-center gap-3 px-4 py-3.5 transition",
              expiringSoon && "bg-destructive/5",
              isHighlighted &&
                (reducedMotion
                  ? // Non-animated alternative: solid ring + bg so the focus is still obvious.
                    "bg-gold/10 ring-2 ring-gold/70"
                  : "flash-highlight"),
            )}
          >
            <div
              className={cn(
                "grid h-10 w-10 place-items-center rounded-xl text-onyx",
                expired ? "bg-card border border-border" : "bg-gradient-gold",
              )}
            >
              <Gift className={cn("h-4 w-4", expired && "text-mist")} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-display text-sm font-bold text-pearl">
                {h.percent}% · {h.label}
              </p>
              <p className="text-[11px] text-mist">
                Unlocked at Lv {h.level} · {fmtDate(h.unlocked_at)}
                {h.expires_at && (
                  <span
                    className={cn(
                      "ml-1 font-mono tabular-nums",
                      expired
                        ? "text-destructive"
                        : expiringSoon
                          ? "text-destructive font-bold"
                          : "text-mist",
                    )}
                  >
                    ·{" "}
                    {expired
                      ? `Expired ${fmtDate(h.expires_at)}`
                      : `${formatCountdown(msLeft)} left`}
                  </span>
                )}
              </p>
            </div>
            {expiringSoon && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-destructive/50 bg-destructive/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-destructive animate-pulse">
                <AlertTriangle className="h-3 w-3" /> Soon
              </span>
            )}
            <span
              className={cn(
                "rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest",
                expired
                  ? "border-border text-mist line-through"
                  : expiringSoon
                    ? "border-destructive/50 bg-destructive/10 text-destructive"
                    : "border-gold/40 bg-gold/10 text-gold",
              )}
            >
              {h.reward_code}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
