import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Activity, Flame, Target, Quote, Clock, CheckCircle2, AlertTriangle, XCircle, ArrowRight, Zap } from "lucide-react";
import {
  getRewardsIntelligence,
  type MomentumStatus,
  type RewardsIntelligence,
} from "@/lib/rewards-intelligence.functions";
import { useAuth } from "@/lib/auth";
import { haptic } from "@/lib/haptics";
import { track, trackOnce } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100];

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function fmtRelative(iso: string | null): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const h = Math.round(ms / 3600_000);
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  const w = Math.round(d / 7);
  return `${w}w ago`;
}

const MOMENTUM_STYLE: Record<
  MomentumStatus,
  { glow: string; chip: string; ring: string; icon: ReactNode }
> = {
  locked_in: {
    glow: "from-emerald-glow/30 to-gold/10",
    chip: "border-gold/40 bg-gold/10 text-gold",
    ring: "ring-gold/40",
    icon: <Flame className="h-4 w-4" />,
  },
  strong_rise: {
    glow: "from-emerald-glow/30 to-emerald-core/10",
    chip: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow",
    ring: "ring-emerald-core/40",
    icon: <Zap className="h-4 w-4" />,
  },
  rebuilding: {
    glow: "from-gold/20 to-gold/5",
    chip: "border-gold/30 bg-gold/5 text-gold",
    ring: "ring-gold/30",
    icon: <Activity className="h-4 w-4" />,
  },
  comeback_mode: {
    glow: "from-destructive/20 to-gold/5",
    chip: "border-destructive/40 bg-destructive/10 text-destructive",
    ring: "ring-destructive/30",
    icon: <DiamondIcon className="h-4 w-4" />,
  },
  warming_up: {
    glow: "from-emerald-core/15 to-card/5",
    chip: "border-border bg-card/60 text-mist",
    ring: "ring-border",
    icon: <DiamondIcon className="h-4 w-4" />,
  },
};

export const RewardsIntelligencePanel = memo(function RewardsIntelligencePanel() {
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const fn = useServerFn(getRewardsIntelligence);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["rewards", "intelligence", user?.id ?? null],
    enabled: !!user,
    // The server fn is auth-gated and throws a raw `Response` (401) for
    // signed-out / expired sessions. Swallow it here so it never escapes as
    // an unhandled "[object Response]" runtime error / blank screen — the
    // panel falls back to its onboarding shell instead.
    queryFn: async () => {
      try {
        return await fn({});
      } catch {
        return null;
      }
    },
    staleTime: 60_000,
    retry: false,
    throwOnError: false,
  });

  // The server fn is auth-gated: signed-out/expired sessions surface as an
  // error (or a non-conforming payload). Never assume `momentum` exists.
  const intel: RewardsIntelligence | null =
    data && typeof data === "object" && (data as RewardsIntelligence).momentum
      ? (data as RewardsIntelligence)
      : null;

  // Haptic on status improvement (e.g. moving to locked_in / strong_rise).
  const lastStatus = useRef<MomentumStatus | null>(null);
  useEffect(() => {
    const s = intel?.momentum?.status;
    if (!s) return;
    if (
      lastStatus.current &&
      lastStatus.current !== s &&
      (s === "locked_in" || s === "strong_rise")
    ) {
      haptic([8, 30, 14]);
    }
    lastStatus.current = s;
  }, [intel?.momentum?.status]);

  // Analytics: streak milestones + positive XP delta (once/day).
  useEffect(() => {
    if (!intel?.momentum) return;
    const { streakDays, deltaPct, last7Xp } = intel.momentum;
    for (const m of STREAK_MILESTONES) {
      if (streakDays >= m) {
        trackOnce(`rewards_streak_hit:${m}`, "rewards_streak_hit", {
          milestone: m,
          streak: streakDays,
        });
      }
    }
    if (deltaPct > 0 && last7Xp > 0) {
      const dayKey = new Date().toISOString().slice(0, 10);
      trackOnce(`rewards_xp_gain:${dayKey}`, "rewards_xp_gain", {
        deltaPct,
        last7Xp,
        prev7Xp: intel.momentum.prev7Xp,
      });
    }
  }, [intel]);

  if (isLoading) {
    return <IntelligenceSkeleton />;
  }

  // On error or empty result, still render a useful onboarding shell so the
  // page never goes dark.
  const safe: RewardsIntelligence =
    intel ??
    ({
      momentum: {
        status: "warming_up",
        label: "Warming up",
        sub: "Your reward engine is calibrating to your rhythm.",
        streakDays: 0,
        last7Xp: 0,
        prev7Xp: 0,
        deltaPct: 0,
        activeDaysLast14: 0,
        lastActiveAt: null,
      },
      nextUnlock: null,
      insights: [
        "Consistency outranks hype. One honest session beats a loud week.",
        "Show up for the rep nobody is watching. That's the one that counts.",
      ],
      timeline: [],
    } as RewardsIntelligence);

  return (
    <div className="mt-6 space-y-4">
      <MomentumCard m={safe.momentum} reduced={!!reduced} errored={isError} />
      <NextUnlockCard nu={safe.nextUnlock} reduced={!!reduced} />
      <InsightsCard insights={safe.insights} reduced={!!reduced} />
      <TimelineCard timeline={safe.timeline} />
    </div>
  );
});

function MomentumCard({
  m,
  reduced,
  errored,
}: {
  m: RewardsIntelligence["momentum"];
  reduced: boolean;
  errored: boolean;
}) {
  const style = MOMENTUM_STYLE[m.status];
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "relative overflow-hidden rounded-3xl border border-border bg-card/70 p-5 backdrop-blur-2xl shadow-depth-2",
        "ring-1",
        style.ring,
      )}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute -top-20 right-[-40px] h-56 w-56 rounded-full opacity-40 blur-3xl bg-gradient-to-br",
          style.glow,
        )}
      />
      <header className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.3em] text-mist">Momentum</p>
          <h3 className="mt-1 flex items-center gap-2 font-display text-lg font-bold text-pearl">
            {style.icon} {m.label}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-mist">{m.sub}</p>
          {errored && (
            <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-mist">
              Cached signal · refreshing in background
            </p>
          )}
        </div>
        <div className={cn("shrink-0 rounded-2xl border px-3 py-2 text-right", style.chip)}>
          <p className="text-[9px] uppercase tracking-[0.22em] opacity-80">Streak</p>
          <p className="font-display text-lg font-bold tabular-nums leading-none text-pearl">
            {m.streakDays}d
          </p>
        </div>
      </header>

      <div className="relative mt-4 grid grid-cols-3 gap-2">
        <MiniStat label="Last 7d XP" value={String(m.last7Xp)} tone="emerald" />
        <MiniStat
          label="Δ vs prev"
          value={`${m.deltaPct >= 0 ? "+" : ""}${m.deltaPct}%`}
          tone={m.deltaPct >= 0 ? "emerald" : "destructive"}
        />
        <MiniStat label="Active days /14" value={`${m.activeDaysLast14}`} tone="gold" />
      </div>

      {/* Momentum pulse bar — visualises last7 vs prev7. */}
      <div className="relative mt-4 h-2 overflow-hidden rounded-full border border-border/60 bg-background/60">
        <motion.div
          initial={{ width: 0 }}
          animate={{
            width: `${Math.min(100, Math.round((m.last7Xp / Math.max(50, m.last7Xp + m.prev7Xp)) * 100))}%`,
          }}
          transition={{ duration: reduced ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] }}
          className="h-full rounded-full"
          style={{
            background:
              "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow), var(--gold))",
          }}
        />
      </div>
      <p className="relative mt-2 flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-mist">
        <span>Last active {fmtRelative(m.lastActiveAt)}</span>
        <span>Prev 7d · {m.prev7Xp} XP</span>
      </p>
    </motion.section>
  );
}

function NextUnlockCard({
  nu,
  reduced,
}: {
  nu: RewardsIntelligence["nextUnlock"];
  reduced: boolean;
}) {
  if (!nu) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl border border-gold/30 bg-gradient-to-br from-card/70 to-gold/5 p-5 backdrop-blur-2xl"
      >
        <p className="text-[10px] uppercase tracking-[0.3em] text-gold">Next unlock</p>
        <h3 className="mt-1 font-display text-lg font-bold text-pearl">Legend status confirmed</h3>
        <p className="mt-1 text-[12px] text-mist">
          Every reward tier unlocked. Keep the cadence — your discipline is the flex now.
        </p>
      </motion.section>
    );
  }
  const eta =
    nu.estimatedDays == null
      ? "—"
      : nu.estimatedDays === 1
        ? "≈1 day"
        : nu.estimatedDays <= 14
          ? `≈${nu.estimatedDays} days`
          : `≈${Math.ceil(nu.estimatedDays / 7)} weeks`;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-3xl border border-emerald-core/30 bg-card/70 p-5 backdrop-blur-2xl shadow-depth-2"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-20 left-[-40px] h-56 w-56 rounded-full opacity-25 blur-3xl"
        style={{
          background: "radial-gradient(closest-side, var(--emerald-glow), transparent 70%)",
        }}
      />
      <header className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.3em] text-mist">Next unlock</p>
          <h3 className="mt-1 font-display text-lg font-bold text-pearl">
            {nu.percent}% off · {nu.label}
          </h3>
          <p className="mt-1 text-[12px] text-mist">
            Reach Lv {nu.level} · code <span className="font-mono text-gold">{nu.code}</span>
          </p>
        </div>
        <div className="shrink-0 rounded-2xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-right">
          <p className="text-[9px] uppercase tracking-[0.22em] text-emerald-glow">ETA</p>
          <p className="font-display text-base font-bold text-pearl leading-none">{eta}</p>
        </div>
      </header>

      <div className="relative mt-4 grid grid-cols-2 gap-2">
        <MiniStat label="XP remaining" value={`${nu.xpRemaining}`} tone="emerald" />
        <MiniStat
          label="Per active day"
          value={nu.xpPerActiveDay > 0 ? `${nu.xpPerActiveDay} XP` : "—"}
          tone="gold"
        />
      </div>

      <div className="relative mt-3 flex items-start gap-2 rounded-2xl border border-border/60 bg-background/40 px-3 py-2.5">
        <Target className="mt-0.5 h-3.5 w-3.5 text-emerald-glow" />
        <p className="text-[12px] leading-relaxed text-mist">{nu.activitySuggestion}</p>
      </div>

      {/* Static intensity bar (motion policy: no looping sweeps off /) */}
      {nu.xpPerActiveDay > 0 && (
        <div
          aria-hidden
          className="relative mt-3 h-[2px] rounded-full overflow-hidden bg-background/60"
        >
          <div
            className="h-full w-2/3 rounded-full"
            style={{
              background: "linear-gradient(90deg, transparent, var(--emerald-glow), transparent)",
            }}
          />
        </div>
      )}
    </motion.section>
  );
}

function InsightsCard({ insights, reduced }: { insights: string[]; reduced: boolean }) {
  const [idx, setIdx] = useState(0);
  const list = insights.length > 0 ? insights : ["Discipline > hype. Always."];
  useEffect(() => {
    if (reduced || list.length <= 1) return;
    const id = window.setInterval(() => {
      setIdx((i) => (i + 1) % list.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [list.length, reduced]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-3xl border border-border bg-card/60 px-5 py-4 backdrop-blur-xl"
    >
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-mist">
          <Quote className="h-3 w-3 text-emerald-glow" /> Discipline insight
        </p>
        {/* Insight dots: the visible pill stays 6px tall but the BUTTON is a
            24px hit area (WCAG 2.2 SC 2.5.8 minimum) with padding doing the
            work; -my pulls the row back so header layout is unchanged. Same
            technique as the /compete season-step dots. */}
        <div className="-my-[9px] flex gap-1" role="tablist" aria-label="Insight">
          {list.map((_, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={i === idx}
              aria-label={`Insight ${i + 1}`}
              onClick={() => {
                setIdx(i);
                haptic(6);
              }}
              className="flex h-6 items-center px-1.5"
            >
              <span
                aria-hidden
                className={cn(
                  "block h-1.5 w-4 rounded-full transition",
                  i === idx ? "bg-emerald-glow" : "bg-border",
                )}
              />
            </button>
          ))}
        </div>
      </div>
      <div className="relative mt-2 min-h-[44px]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={idx}
            initial={{ opacity: 0, y: reduced ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -6 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="font-display text-[14px] leading-snug text-pearl"
          >
            {list[idx]}
          </motion.p>
        </AnimatePresence>
      </div>
    </motion.section>
  );
}

function TimelineCard({ timeline }: { timeline: RewardsIntelligence["timeline"] }) {
  if (!timeline || timeline.length === 0) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl border border-dashed border-border/60 bg-card/40 px-5 py-6 text-center backdrop-blur-xl"
      >
        <p className="text-[10px] uppercase tracking-[0.3em] text-mist">Reward timeline</p>
        <p className="mt-1 font-display text-sm font-bold text-pearl">
          Your timeline is waiting for its first unlock.
        </p>
        <p className="mt-1 text-[12px] text-mist">
          Reach Lv 3 to drop the first entry into your trophy log.
        </p>
      </motion.section>
    );
  }
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-3xl border border-border bg-card/60 px-5 py-4 backdrop-blur-xl"
    >
      <p className="text-[10px] uppercase tracking-[0.3em] text-mist">Reward timeline</p>
      <ol className="relative mt-3 space-y-3 before:absolute before:left-[15px] before:top-1 before:h-[calc(100%-8px)] before:w-px before:bg-border/60">
        {timeline.map((e) => {
          const iconWrap =
            e.kind === "unlocked"
              ? "bg-gradient-gold text-onyx"
              : e.kind === "expiring_soon"
                ? "bg-destructive/15 text-destructive border border-destructive/40"
                : "bg-card text-mist border border-border";
          const icon =
            e.kind === "unlocked" ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : e.kind === "expiring_soon" ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            );
          return (
            <li key={e.id} className="relative flex items-start gap-3 pl-1">
              <div
                className={cn(
                  "z-[1] grid h-8 w-8 shrink-0 place-items-center rounded-full",
                  iconWrap,
                )}
              >
                {icon}
              </div>
              <button
                type="button"
                onClick={() => {
                  haptic(8);
                  track("rewards_timeline_tap", {
                    code: e.code,
                    kind: e.kind,
                    level: e.level,
                  });
                  const el = document.getElementById(`history-${e.code}`);
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
                className="min-w-0 flex-1 rounded-2xl border border-border/60 bg-background/40 px-3 py-2 text-left transition hover:border-emerald-core/40 hover:bg-background/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-core/60"
                aria-label={`Open history for ${e.code}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-display text-sm font-bold text-pearl">
                    {e.percent}% · {e.label}
                  </p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-gold">
                    {e.code}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-mist">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Lv {e.level} · {fmtDate(e.at)}
                  </span>
                  {e.kind === "expiring_soon" && e.expiresAt && (
                    <span className="ml-2 text-destructive">
                      <ArrowRight className="inline h-3 w-3" /> expires {fmtDate(e.expiresAt)}
                    </span>
                  )}
                  {e.kind === "expired" && e.expiresAt && (
                    <span className="ml-2 text-mist line-through">
                      expired {fmtDate(e.expiresAt)}
                    </span>
                  )}
                </p>
              </button>
            </li>
          );
        })}
      </ol>
    </motion.section>
  );
}

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "emerald" | "gold" | "destructive";
}) {
  const toneCls =
    tone === "emerald"
      ? "border-emerald-core/30 text-emerald-glow"
      : tone === "gold"
        ? "border-gold/30 text-gold"
        : "border-destructive/40 text-destructive";
  return (
    <div
      className={cn("flex flex-col gap-1 rounded-2xl border bg-background/40 px-3 py-2", toneCls)}
    >
      <span className="text-[9px] uppercase tracking-[0.18em] opacity-80">{label}</span>
      <span className="font-display text-sm font-bold text-pearl tabular-nums">{value}</span>
    </div>
  );
}

function IntelligenceSkeleton() {
  return (
    <div className="mt-6 space-y-4">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="relative h-32 overflow-hidden rounded-3xl border border-border bg-card/40"
        >
          <div
            className="absolute inset-0 animate-pulse"
            style={{
              background:
                "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 8%, transparent) 50%, transparent 70%)",
            }}
          />
        </div>
      ))}
    </div>
  );
}
