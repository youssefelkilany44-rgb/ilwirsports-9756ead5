import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Flame, Shield, Clock, AlertTriangle, CheckCircle2, ChevronRight, X, Sparkles, Crown, Award } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { motion, AnimatePresence } from "framer-motion";
import type { UserStreak } from "@/lib/user-streaks.functions";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";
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
  const { reduced } = useMotionPreference();
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Live 1-minute tick while the modal is open so hours/minutes stay fresh.
  const [tickNow, setTickNow] = useState(() => Date.now());
  useEffect(() => {
    if (!detailsOpen) return;
    setTickNow(Date.now());
    const id = window.setInterval(() => setTickNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [detailsOpen]);

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label={t("sk.loading")}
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
  const liveDiffMs = streak.expires_at ? Math.max(0, new Date(streak.expires_at).getTime() - tickNow) : null;
  const hoursRemaining = liveDiffMs !== null ? Math.floor(liveDiffMs / 3_600_000) : (streak.hours_remaining ?? 0);
  const minutesRemaining = liveDiffMs !== null ? Math.floor((liveDiffMs % 3_600_000) / 60_000) : (streak.minutes_remaining ?? 0);
  const isActiveToday = streak.is_active_today ?? false;
  const status = streak.streak_status ?? "inactive";
  const isUnstarted = current === 0 || status === "inactive" || status === "broken";
  const tier = (streak.tier ?? "free") as MembershipTier;
  const isPaidMember = tier === "plus" || tier === "pro" || tier === "elite";
  const tierLabel = TIER_LABEL[tier] ?? "Free";
  const tierSecondaryPerk =
    tier === "elite"
      ? {
          title: "10% Store Discount + Free Shipping + 25% Comp Savings",
          detail: "Every store order, shipping fee, and competition entry gets your Elite pass advantage.",
        }
      : tier === "pro"
        ? {
            title: "5% Store Discount + 10% Comp Savings + AI Insights",
            detail: "Your Pro pass unlocks store savings, competition discounts, and AI match intelligence.",
          }
        : {
            title: "Instant City Broadcast & Early Store Access",
            detail: "Your ILWIR+ pass gives your hosted games priority reach and early drops access.",
          };

  return (
    <>
      <button
        type="button"
        onClick={() => setDetailsOpen(true)}
        aria-label={t("sk.aria", { n: current })}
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
                  {t("sk.secured")}
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3 text-amber-300" />
                  {t("sk.hoursLeft", { n: hoursRemaining })}
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1 text-[9.5px] text-mist">
              <Shield className="h-2.5 w-2.5 text-gold" />
              {t("sk.freezes", { a: freezes, b: cap })}
            </span>
          </div>
        ) : (
          <span className="mt-1 text-[10px] text-mist flex items-center gap-0.5 group-hover:text-pearl">
            <span>{t("sk.tap")}</span>
            <ChevronRight className="h-3 w-3 opacity-60" />
          </span>
        )}

        {longest > 0 && (
          <p className="mt-1 text-[9.5px] font-mono uppercase tracking-wider text-mist/80">
            {t("sk.best", { n: longest })}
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-display text-xs font-bold text-pearl">
                      <Clock className="h-3.5 w-3.5 text-gold" />
                      {isUnstarted ? "Today's Window" : "Hours Remaining"}
                    </span>
                    <span
                      data-testid="streak-status-pill"
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider tabular-nums",
                        isActiveToday
                          ? "bg-emerald-500/15 text-emerald-glow border border-emerald-500/30"
                          : isUnstarted
                            ? "bg-gold/15 text-gold-ink border border-gold/40"
                            : "bg-amber-500/20 text-amber-200 border border-amber-500/40 animate-pulse",
                      )}
                    >
                      {isActiveToday
                        ? "Secured Today"
                        : isUnstarted
                          ? `Ready to Start · ${hoursRemaining}h ${minutesRemaining}m left today`
                          : `${hoursRemaining}h ${minutesRemaining}m left tonight`}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-pearl/90">
                    {isActiveToday
                      ? "Secured Today · Protected until tomorrow midnight."
                      : isUnstarted
                        ? `${hoursRemaining}h ${minutesRemaining}m left today to ignite Day 1. Attend or host any session before midnight.`
                        : streak?.what_breaks_it ??
                          "Attend or host a session each calendar day before midnight to keep your run alive."}
                  </p>
                </div>

                {/* Active Paid Pass Celebration OR Free Upgrade Guidance */}
                {isPaidMember ? (
                  <div
                    data-testid="streak-active-pass-banner"
                    className="rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 via-card to-emerald-core/10 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-gold-ink">
                        <Crown className="h-3.5 w-3.5 text-gold" />
                        Your {tierLabel} Pass is Active
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-ink">
                        {freezes} / {cap} Freezes
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <motion.div
                        initial={reduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25 }}
                        className="rounded-xl border border-gold/30 bg-background/70 p-3"
                      >
                        <p className="flex items-center gap-1.5 text-xs font-bold text-pearl">
                          <Shield className="h-3.5 w-3.5 text-gold" />
                          2 Streak Freezes Protected
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-mist">
                          Protected automatically — if a match day slips by, your pass saves your streak. Refills on the 1st of each month.
                        </p>
                      </motion.div>
                      <motion.div
                        initial={reduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: 0.08 }}
                        className="rounded-xl border border-emerald-core/30 bg-background/70 p-3"
                      >
                        <p className="flex items-center gap-1.5 text-xs font-bold text-pearl">
                          <Award className="h-3.5 w-3.5 text-emerald-glow" />
                          {tierSecondaryPerk.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-mist">
                          {tierSecondaryPerk.detail}
                        </p>
                      </motion.div>
                    </div>
                    {tier === "plus" && (
                      <Link
                        to="/membership"
                        search={{ highlight: "pro" } as never}
                        data-testid="streak-go-pro-btn"
                        onClick={() => setDetailsOpen(false)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#E6C987] via-[#D4AF37] to-[#F3DC9B] px-4 py-2.5 text-center font-display text-xs font-extrabold uppercase tracking-wider text-[#0A0E12] shadow-md transition hover:brightness-105"
                      >
                        <DiamondIcon className="h-3.5 w-3.5" />
                        Go Pro · Unlock 5% Store &amp; AI Insights
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-gold/30 bg-gold/5 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-display text-xs font-bold text-gold-ink">
                        <Shield className="h-3.5 w-3.5 text-gold" />
                        Streak Protection
                      </span>
                      <span className="font-mono text-xs font-bold text-pearl tabular-nums">
                        {freezes} / {cap} Freezes Available
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-pearl/90">
                      {streak?.what_protects_it ??
                        "Streak freezes automatically absorb 1 missed day without resetting your streak."}
                    </p>

                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/70 bg-background/60 p-2.5 text-[11px]">
                      <div className="flex items-center gap-2">
                        <Shield className="h-4 w-4 shrink-0 text-mist" />
                        <div>
                          <p className="font-bold text-pearl">1 Freeze</p>
                          <p className="text-[10px] text-mist">Free account</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 shrink-0 text-gold" />
                        <div>
                          <p className="font-bold text-gold-ink">2 Freezes / mo</p>
                          <p className="text-[10px] text-mist">ILWIR+ &amp; Pro</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Link
                        to="/membership"
                        search={{ highlight: "plus" } as never}
                        data-testid="streak-go-plus-btn"
                        onClick={() => setDetailsOpen(false)}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-slate-300/70 bg-gradient-to-r from-[#E5E9F0] via-[#CBD5E1] to-[#F1F5F9] px-3 py-2 text-center font-display text-xs font-extrabold uppercase tracking-wider text-[#0A0E12] shadow-sm transition hover:brightness-105"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        Go Plus
                      </Link>
                      <Link
                        to="/membership"
                        search={{ highlight: "pro" } as never}
                        data-testid="streak-go-pro-btn"
                        onClick={() => setDetailsOpen(false)}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-amber-300/70 bg-gradient-to-r from-[#E6C987] via-[#D4AF37] to-[#F3DC9B] px-3 py-2 text-center font-display text-xs font-extrabold uppercase tracking-wider text-[#0A0E12] shadow-md transition hover:brightness-105"
                      >
                        <DiamondIcon className="h-3.5 w-3.5" />
                        Go Pro
                      </Link>
                    </div>
                  </div>
                )}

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
