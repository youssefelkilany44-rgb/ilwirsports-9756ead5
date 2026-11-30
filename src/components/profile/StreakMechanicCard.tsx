import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Flame, Shield, Clock, AlertTriangle, CheckCircle2, ChevronRight, X, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { motion, AnimatePresence } from "framer-motion";
import type { UserStreak } from "@/lib/user-streaks.functions";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  streak?: UserStreak | null;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  className?: string;
};

export function StreakMechanicCard({
  streak,
  isLoading,
  isError,
  onRetry,
  className,
}: Props) {
  const { t } = useI18n();
  const [detailsOpen, setDetailsOpen] = useState(false);

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading streak"
        className={cn(
          "group relative flex flex-col items-center justify-center rounded-2xl border border-gold/20 bg-gold/5 p-2.5 text-center animate-pulse",
          className,
        )}
      >
        <div className="h-14 w-14 rounded-full bg-graphite/60 border border-gold/20" />
        <div className="mt-2 h-3 w-12 rounded bg-muted/40" />
        <div className="mt-1.5 h-3 w-16 rounded bg-muted/30" />
      </div>
    );
  }

  if (isError || streak == null) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "group relative flex flex-col items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/5 p-2.5 text-center",
          className,
        )}
      >
        <div className="relative grid h-14 w-14 place-items-center rounded-full border-2 border-rose-500/40 bg-graphite/60 shadow-inner">
          <AlertTriangle className="h-6 w-6 text-rose-400" />
        </div>

        <p className="mt-1.5 font-display text-xs font-bold text-pearl">
          {t("profile.stats.streak")}
        </p>

        <span className="mt-1 text-[11px] font-medium text-rose-300">
          Couldn't load
        </span>

        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/20 active:scale-95 transition"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const current = streak.current_days ?? 0;
  const longest = streak.longest_days ?? current;
  const freezes = streak.freezes_available ?? 1;
  const cap = streak.freeze_cap ?? 1;
  const hoursRemaining = streak.hours_remaining ?? 0;
  const minutesRemaining = streak.minutes_remaining ?? 0;
  const isActiveToday = streak.is_active_today ?? false;
  const status = streak.streak_status ?? "inactive";
  const tier = streak.tier;
  const isPro = tier === "pro" || tier === "plus" || tier === "elite";

  return (
    <>
      <button
        type="button"
        onClick={() => setDetailsOpen(true)}
        aria-label={`Streak details: ${current} days. Click to view rules and hours remaining.`}
        className={cn(
          "group relative flex flex-col items-center rounded-2xl border border-gold/30 bg-gold/5 p-2.5 text-center transition-all hover:border-gold/60 hover:bg-gold/10 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60",
          className,
        )}
      >
        <div className="relative flex items-center justify-center">
          <div className="relative grid h-14 w-14 place-items-center rounded-full border-2 border-gold/40 bg-graphite/60 shadow-inner">
            <Flame className="h-6 w-6 text-gold transition-transform group-hover:scale-110" />
          </div>
          {current > 0 && (
            <span className="absolute -top-1 -right-1 rounded-full bg-gold px-1.5 py-0.2 font-mono text-[9px] font-bold text-obsidian shadow">
              {current}d
            </span>
          )}
        </div>

        <p className="mt-1.5 font-display text-xs font-bold text-pearl">
          {t("profile.stats.streak")}
        </p>

        {current > 0 ? (
          <div className="mt-1 flex flex-col items-center gap-0.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-wide",
                isActiveToday
                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-glow"
                  : "border border-amber-500/40 bg-amber-500/20 text-amber-200 animate-pulse",
              )}
            >
              {isActiveToday ? (
                <>
                  <CheckCircle2 className="h-3 w-3 text-emerald-glow" />
                  Secured
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3 text-amber-300" />
                  {hoursRemaining}h left
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1 text-[9.5px] text-mist">
              <Shield className="h-2.5 w-2.5 text-gold" />
              {freezes}/{cap} freezes
            </span>
          </div>
        ) : (
          <span className="mt-1 text-[10px] text-mist flex items-center gap-0.5 group-hover:text-pearl">
            <span>Tap for rules</span>
            <ChevronRight className="h-3 w-3 opacity-60" />
          </span>
        )}

        {longest > 0 && (
          <p className="mt-1 text-[9.5px] font-mono uppercase tracking-wider text-mist/80">
            Best: {longest}d
          </p>
        )}
      </button>

      {/* Interactive Details Modal — portaled to document.body so parent Hero backdrop-filter/overflow never clips it */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {detailsOpen && (
              <div
                onClick={(e) => {
                  if (e.target === e.currentTarget) setDetailsOpen(false);
                }}
                data-testid="streak-mechanic-portal-modal"
                className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center bg-obsidian/85 p-0 sm:p-4 pt-[max(env(safe-area-inset-top),16px)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="streak-modal-title"
                  initial={{ opacity: 0, y: 30, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 20, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="relative flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-gold/30 bg-card p-6 shadow-2xl"
                >
              <div className="flex items-center justify-between pb-3 border-b border-border/50">
                <div className="flex items-center gap-2">
                  <div className="grid h-8 w-8 place-items-center rounded-xl bg-gold/15 text-gold border border-gold/30">
                    <Flame className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 id="streak-modal-title" className="font-display text-base font-bold text-pearl">
                      Daily Streak Mechanics
                    </h2>
                    <p className="text-[11px] text-mist">Canonical user_streaks ledger</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailsOpen(false)}
                  aria-label="Close streak details"
                  className="grid h-8 w-8 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-4 py-4 text-left">
                {/* Current vs Longest Banner */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-gold/30 bg-gold/5 p-3 text-center">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-mist">Current Run</p>
                    <p className="mt-0.5 font-display text-2xl font-black text-gold">
                      {current} <span className="text-xs font-normal text-pearl">days</span>
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border/60 bg-graphite/40 p-3 text-center">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-mist">Longest Run</p>
                    <p className="mt-0.5 font-display text-2xl font-black text-pearl">
                      {longest} <span className="text-xs font-normal text-mist">days</span>
                    </p>
                  </div>
                </div>

                {/* Hours remaining countdown box */}
                <div className="rounded-2xl border border-border/80 bg-background/60 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-display text-xs font-bold text-pearl">
                      <Clock className="h-3.5 w-3.5 text-gold" />
                      Hours Remaining
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider",
                        isActiveToday
                          ? "bg-emerald-500/15 text-emerald-glow border border-emerald-500/30"
                          : "bg-amber-500/20 text-amber-200 border border-amber-500/40 animate-pulse",
                      )}
                    >
                      {isActiveToday ? "Secured for today" : `${hoursRemaining}h ${minutesRemaining}m left`}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-pearl/90">
                    {streak?.what_breaks_it ??
                      "Attend or host a session each calendar day before midnight to keep your run alive."}
                  </p>
                </div>

                {/* What protects it — Streak Freezes & Pro perk */}
                <div className="rounded-2xl border border-gold/30 bg-gold/5 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-display text-xs font-bold text-gold">
                      <Shield className="h-3.5 w-3.5" />
                      Streak Protection
                    </span>
                    <span className="font-mono text-xs font-bold text-pearl">
                      {freezes} / {cap} Freezes Available
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-pearl/90">
                    {streak?.what_protects_it ??
                      "Streak freezes automatically absorb 1 missed day without resetting your streak."}
                  </p>

                  <div className="rounded-xl border border-gold/20 bg-graphite/40 p-2.5 text-[11px] text-mist">
                    <p className="font-semibold text-pearl flex items-center gap-1">
                      <Sparkles className="h-3 w-3 text-gold" />
                      Pro Perk: 2 Streak Freezes
                    </p>
                    <p className="mt-0.5">
                      Free accounts carry 1 freeze per month. Pro and Plus athletes carry 2 freezes per month,
                      refilled on the 1st of each month.
                    </p>
                  </div>
                </div>

                {/* What breaks it summary */}
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-display text-xs font-bold text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    What Breaks It
                  </div>
                  <p className="text-xs leading-relaxed text-rose-100/90">
                    A streak resets to 0 if a full calendar day passes without attending or hosting an ILWIR
                    sports session AND no streak freezes remain in your reserve.
                  </p>
                </div>

                {!isPro && (
                  <div className="pt-2">
                    <Link
                      to="/membership"
                      onClick={() => setDetailsOpen(false)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-full bg-gradient-gold py-2.5 text-center font-display text-xs font-bold uppercase tracking-wider text-obsidian shadow-lg hover:brightness-110 transition"
                    >
                      <DiamondIcon className="h-3.5 w-3.5" />
                      Upgrade to Pro for 2 Freezes
                    </Link>
                  </div>
                )}
              </div>

              <div className="sticky bottom-0 z-10 -mx-6 mt-auto border-t border-border/80 bg-card/95 px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex justify-end">
                <button
                  type="button"
                  onClick={() => setDetailsOpen(false)}
                  className="w-full rounded-full border border-border py-2 text-xs font-semibold text-mist hover:text-pearl transition"
                >
                  Close
                </button>
              </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
