import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import { Flame, Trophy, Star } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Cinematic XP celebration overlay — fires when a participant's attendance
 * is confirmed. Shows animated XP counter, streak flame, and reward cards.
 */
export function XpCelebration({
  open,
  xp = 120,
  streak = 1,
  rewards = ["+10% Locker discount", "Barakah streak +1", "Squad MVP boost"],
  onDone,
}: {
  open: boolean;
  xp?: number;
  streak?: number;
  rewards?: string[];
  onDone?: () => void;
}) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!open) {
      setCount(0);
      return;
    }
    const start = Date.now();
    const dur = 1400;
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / dur);
      // ease-out cubic
      const e = 1 - Math.pow(1 - t, 3);
      setCount(Math.round(xp * e));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate?.([40, 50, 80]);
    }
    const auto = setTimeout(() => onDone?.(), 4600);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(auto);
    };
  }, [open, xp, onDone]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center bg-onyx/90 px-5 backdrop-blur-xl"
          onClick={onDone}
        >
          {/* Floating particles */}
          {Array.from({ length: 18 }).map((_, i) => (
            <motion.span
              key={i}
              aria-hidden
              className="pointer-events-none absolute h-1.5 w-1.5 rounded-full"
              style={{
                background: i % 2 ? "oklch(0.78 0.16 160)" : "oklch(0.85 0.14 80)",
                boxShadow: "0 0 12px currentColor",
                color: i % 2 ? "oklch(0.78 0.16 160)" : "oklch(0.85 0.14 80)",
                left: `${5 + ((i * 53) % 90)}%`,
                top: `${10 + ((i * 31) % 80)}%`,
              }}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: [0, 1, 0], scale: [0, 1.2, 0], y: [0, -40, -80] }}
              transition={{ duration: 2.2, delay: i * 0.06, repeat: Infinity, repeatDelay: 0.4 }}
            />
          ))}

          <motion.div
            initial={{ scale: 0.8, y: 30 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.8, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 22 }}
            className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-onyx p-7 text-center shadow-elegant"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden
              className="absolute inset-0 opacity-70"
              style={{
                background:
                  "radial-gradient(70% 50% at 50% -10%, oklch(0.62 0.16 160 / 0.5), transparent 70%)",
              }}
            />
            <div className="relative">
              <motion.div
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0.1, type: "spring", stiffness: 200 }}
                className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-core/20"
              >
                <Trophy className="h-10 w-10 text-gold drop-shadow-[0_0_18px_oklch(0.85_0.14_80)]" />
              </motion.div>

              <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
                Attendance confirmed
              </p>
              <h3 className="mt-2 font-display text-2xl font-bold text-pearl">
                MashaAllah — you showed up.
              </h3>

              {/* XP counter */}
              <div className="mt-6 flex items-center justify-center gap-2">
                <DiamondIcon className="h-5 w-5 text-gold" />
                <motion.span
                  className="font-display text-5xl font-black tracking-tight"
                  style={{
                    background:
                      "linear-gradient(135deg, oklch(0.85 0.14 80), oklch(0.78 0.16 160))",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 0.7, repeat: 2 }}
                >
                  +{count}
                </motion.span>
                <span className="font-display text-lg font-bold text-mist">XP</span>
              </div>

              {/* Streak flame */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.6 }}
                className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1.5"
              >
                <motion.span
                  animate={{ scale: [1, 1.2, 1], rotate: [-3, 3, -3] }}
                  transition={{ duration: 1.4, repeat: Infinity }}
                >
                  <Flame className="h-4 w-4 text-gold drop-shadow-[0_0_10px_oklch(0.85_0.14_80)]" />
                </motion.span>
                <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold">
                  Streak {streak} {streak === 1 ? "session" : "sessions"}
                </span>
              </motion.div>

              {/* Reward cards */}
              <div className="mt-6 grid gap-2">
                {rewards.map((r, i) => (
                  <motion.div
                    key={r}
                    initial={{ opacity: 0, x: -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.8 + i * 0.18 }}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 px-3.5 py-2.5 text-left"
                  >
                    <div className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-core/20 text-emerald-glow">
                      <Star className="h-4 w-4" />
                    </div>
                    <p className="text-[12px] font-semibold text-pearl">{r}</p>
                  </motion.div>
                ))}
              </div>

              <button
                onClick={onDone}
                className="mt-6 w-full rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.24em] text-onyx shadow-emerald-soft"
              >
                Continue
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
