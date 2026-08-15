import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Crown, Share2, X } from "lucide-react";
import { useLevelUpDetector } from "@/hooks/use-level-up-detector";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { milestoneHaptic } from "@/lib/haptics";
import { nextRewardAfter } from "@/lib/rewards-catalog";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

const SHARE_URL = "https://ilwirsports.app/rewards";

/**
 * Full-screen Level-Up Takeover. Mounted once at the app shell.
 *
 * Triggered by `useLevelUpDetector` when an `xp_events` realtime insert
 * crosses one or more level boundaries. Animation respects motion-prefs:
 * when reduced, renders a static premium card (no count-up, no particles).
 *
 * Strictly additive — does not modify award_xp, REWARDS, reward_unlocks,
 * levelFromXp, or any XP trigger.
 */
export function LevelUpTakeover() {
  const { t } = useI18n();
  const { crossing, dismiss } = useLevelUpDetector();
  const { reduced } = useMotionPreference();
  const [displayLevel, setDisplayLevel] = useState<number | null>(null);
  const [counter, setCounter] = useState<number>(0);

  // Reset + count-up when a fresh crossing arrives.
  useEffect(() => {
    if (!crossing) {
      setDisplayLevel(null);
      return;
    }
    setDisplayLevel(crossing.to);
    if (reduced) {
      setCounter(crossing.to);
      return;
    }
    setCounter(crossing.from);
    const start = Date.now();
    const dur = 1100;
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      setCounter(Math.round(crossing.from + (crossing.to - crossing.from) * e));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    milestoneHaptic();
    return () => cancelAnimationFrame(raf);
  }, [crossing, reduced]);

  if (!crossing || displayLevel === null) return null;
  const next = nextRewardAfter(displayLevel);

  const onShare = async () => {
    const text = `I just hit Level ${displayLevel} on ILWIR Sports 🔥 — built through workrate.`;
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      share?: (data: ShareData) => Promise<void>;
      clipboard?: { writeText: (s: string) => Promise<void> };
    };
    try {
      if (typeof nav.share === "function") {
        await nav.share({ title: "ILWIR Sports", text, url: SHARE_URL });
      } else if (nav.clipboard) {
        await nav.clipboard.writeText(`${text} ${SHARE_URL}`);
      }
    } catch {
      /* user cancelled or share unsupported */
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        key="lvlup-takeover"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduced ? 0 : 0.25 }}
        className="fixed inset-0 z-[100] grid place-items-center bg-onyx/95 px-5"
        role="dialog"
        aria-modal="true"
        aria-label={t("profile.level.reached", { level: displayLevel })}
        onClick={dismiss}
      >
        {/* Particle layer — disabled under reduced motion. */}
        {!reduced &&
          Array.from({ length: 16 }).map((_, i) => (
            <motion.span
              key={i}
              aria-hidden
              className="pointer-events-none absolute h-1.5 w-1.5 rounded-full"
              style={{
                background: i % 2 ? "oklch(0.85 0.14 80)" : "oklch(0.78 0.16 160)",
                boxShadow: "0 0 14px currentColor",
                color: i % 2 ? "oklch(0.85 0.14 80)" : "oklch(0.78 0.16 160)",
                left: `${6 + ((i * 47) % 88)}%`,
                top: `${8 + ((i * 29) % 78)}%`,
              }}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: [0, 1, 0], scale: [0, 1.2, 0], y: [0, -60, -120] }}
              transition={{ duration: 2.4, delay: i * 0.05 }}
            />
          ))}

        <motion.div
          initial={reduced ? false : { scale: 0.85, y: 30 }}
          animate={{ scale: 1, y: 0 }}
          exit={reduced ? undefined : { scale: 0.9, opacity: 0 }}
          transition={{ type: "spring", stiffness: 220, damping: 22 }}
          className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-gold/60 p-7 text-center"
          style={{
            background:
              "linear-gradient(135deg, oklch(0.18 0.02 80 / 0.96), oklch(0.12 0.01 160 / 0.96))",
            boxShadow:
              "0 0 0 1px oklch(0.86 0.08 84 / 0.4), 0 40px 100px -20px oklch(0.78 0.12 82 / 0.7)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={dismiss}
            aria-label={t("common.close")}
            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full border border-border/60 text-mist hover:text-pearl"
          >
            <X className="h-4 w-4" />
          </button>

          <div
            aria-hidden
            className="absolute inset-0 opacity-70"
            style={{
              background:
                "radial-gradient(75% 50% at 50% -10%, oklch(0.78 0.16 160 / 0.45), transparent 70%)",
            }}
          />

          <div className="relative">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-gold/15">
              <Crown className="h-10 w-10 text-gold drop-shadow-[0_0_18px_oklch(0.85_0.14_80)]" />
            </div>

            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
              {t("profile.level.up")}
            </p>
            <h3 className="mt-2 font-display text-2xl font-bold text-pearl">
              {crossing.to - crossing.from > 1
                ? `+${crossing.to - crossing.from} levels at once`
                : "You leveled up"}
            </h3>

            <div className="mt-6 flex items-baseline justify-center gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.28em] text-mist">Lv</span>
              <span
                className="font-display text-6xl font-black tracking-tight"
                style={{
                  background: "linear-gradient(135deg, oklch(0.85 0.14 80), oklch(0.78 0.16 160))",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                {counter}
              </span>
            </div>

            {next ? (
              <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-glow">
                <DiamondIcon className="h-3.5 w-3.5" />
                Next unlock: {next.code} at Level {next.level}
              </p>
            ) : (
              <p className="mt-5 text-[12px] font-medium text-mist">
                Every reward tier unlocked. Legend status.
              </p>
            )}

            <div className="mt-6 grid gap-2">
              <button
                type="button"
                onClick={onShare}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-gold to-amber-400 py-3 text-[11px] font-bold uppercase tracking-[0.24em] text-onyx"
              >
                <Share2 className="h-4 w-4" />
                Share the moment
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="w-full rounded-full border border-border/60 py-2.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-mist hover:text-pearl"
              >
                Continue
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
