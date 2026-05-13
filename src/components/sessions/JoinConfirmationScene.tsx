import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import { Trophy, Check, QrCode, MessageCircle, Sparkles } from "lucide-react";

/**
 * Cinematic free-session join celebration.
 * Emerald stadium burst + "YOU'RE IN" + checklist of unlocks.
 */
export function JoinConfirmationScene({
  open,
  sessionTitle,
  onDone,
}: {
  open: boolean;
  sessionTitle?: string;
  onDone: () => void;
}) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!open) {
      setShown(0);
      return;
    }
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate?.([30, 40, 80]);
    }
    const timers = [400, 750, 1100, 1450].map((t, i) =>
      setTimeout(() => setShown(i + 1), t),
    );
    const auto = setTimeout(onDone, 2400);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(auto);
    };
  }, [open, onDone]);

  const rows = [
    { icon: Check, label: "Slot Confirmed" },
    { icon: QrCode, label: "QR Attendance Ready" },
    { icon: MessageCircle, label: "Session Chat Unlocked" },
    { icon: Sparkles, label: "+20 Brotherhood XP" },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] grid place-items-center bg-onyx/92 px-5 backdrop-blur-xl"
          onClick={onDone}
        >
          {/* Particles */}
          {Array.from({ length: 16 }).map((_, i) => (
            <motion.span
              key={i}
              aria-hidden
              className="pointer-events-none absolute h-1.5 w-1.5 rounded-full"
              style={{
                background: i % 2 ? "oklch(0.78 0.16 160)" : "oklch(0.85 0.14 80)",
                boxShadow: "0 0 14px currentColor",
                color: i % 2 ? "oklch(0.78 0.16 160)" : "oklch(0.85 0.14 80)",
                left: `${6 + ((i * 47) % 88)}%`,
                top: `${12 + ((i * 29) % 76)}%`,
              }}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: [0, 1, 0], scale: [0, 1.2, 0], y: [0, -50, -90] }}
              transition={{ duration: 2, delay: i * 0.06, repeat: Infinity, repeatDelay: 0.6 }}
            />
          ))}

          <motion.div
            initial={{ scale: 0.85, y: 24 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 22 }}
            className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-onyx p-7 text-center shadow-elegant"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden
              className="absolute inset-0 opacity-70"
              style={{
                background:
                  "radial-gradient(70% 50% at 50% -10%, oklch(0.62 0.16 160 / 0.55), transparent 70%)",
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
                Slot confirmed
              </p>
              <h3
                className="mt-2 font-display text-4xl font-black tracking-tight"
                style={{
                  background:
                    "linear-gradient(135deg, oklch(0.85 0.14 80), oklch(0.78 0.16 160))",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                YOU'RE IN
              </h3>
              {sessionTitle && (
                <p className="mt-2 line-clamp-2 text-[12px] font-semibold text-pearl/80">
                  {sessionTitle}
                </p>
              )}

              <div className="mt-6 grid gap-2 text-left">
                {rows.map((r, i) => {
                  const visible = shown > i;
                  return (
                    <motion.div
                      key={r.label}
                      initial={false}
                      animate={{
                        opacity: visible ? 1 : 0.25,
                        x: visible ? 0 : -10,
                      }}
                      transition={{ duration: 0.3 }}
                      className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 px-3.5 py-2.5"
                    >
                      <div className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-core/20 text-emerald-glow">
                        <r.icon className="h-4 w-4" />
                      </div>
                      <p className="flex-1 text-[12px] font-semibold text-pearl">
                        {r.label}
                      </p>
                      {visible && (
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ type: "spring", stiffness: 380, damping: 18 }}
                          className="text-emerald-glow"
                        >
                          <Check className="h-4 w-4" />
                        </motion.span>
                      )}
                    </motion.div>
                  );
                })}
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
