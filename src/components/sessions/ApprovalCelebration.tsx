/**
 * Cinematic "Payment Approved" celebration. Mounted once when the
 * participant's payment status transitions pending → approved. Emits an
 * emerald burst, floating XP visuals, and a confirmation pulse, then
 * dismisses itself after ~3.2s. Calls `onClose` so the parent can stop
 * mounting it.
 */
import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  open: boolean;
  onClose: () => void;
  xpPreview?: Array<{ label: string; amount: number }>;
};

const DEFAULT_XP = [
  { label: "Session Participation", amount: 40 },
  { label: "Attendance Bonus", amount: 20 },
  { label: "Fair Play", amount: 10 },
];

export function ApprovalCelebration({ open, onClose, xpPreview }: Props) {
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(onClose, 3200);
    return () => clearTimeout(t);
  }, [open, onClose]);

  const xp = xpPreview ?? DEFAULT_XP;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center px-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          aria-live="polite"
          role="status"
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* Emerald burst */}
          <motion.div
            aria-hidden
            className="pointer-events-none absolute h-[480px] w-[480px] rounded-full bg-emerald-400/30 blur-3xl"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [0.4, 1.4, 1.1], opacity: [0, 0.9, 0.5] }}
            transition={{ duration: 1.4, ease: "easeOut" }}
          />

          {/* Card */}
          <motion.div
            className="relative w-full max-w-sm rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-900/60 via-background/80 to-background/60 p-7 text-center backdrop-blur-2xl shadow-[0_20px_80px_-20px_rgba(16,185,129,0.6)]"
            initial={{ scale: 0.85, y: 20, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: "spring", stiffness: 240, damping: 22 }}
          >
            <motion.div
              className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/20 ring-2 ring-emerald-400/50"
              initial={{ scale: 0 }}
              animate={{ scale: [0, 1.15, 1] }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            >
              <CheckCircle2 className="h-12 w-12 text-emerald-300" />
            </motion.div>

            <motion.h2
              className="mt-5 text-2xl font-semibold tracking-tight"
              initial={{ y: 8, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2 }}
            >
              Payment Approved
            </motion.h2>
            <motion.p
              className="mt-1 text-sm text-muted-foreground"
              initial={{ y: 8, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 }}
            >
              You're confirmed for the session.
            </motion.p>

            {/* XP preview */}
            <motion.ul
              className="mt-5 space-y-1.5 text-left"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45 }}
            >
              {xp.map((x, i) => (
                <motion.li
                  key={x.label}
                  className="flex items-center justify-between rounded-lg border border-emerald-400/15 bg-emerald-500/5 px-3 py-1.5 text-xs"
                  initial={{ x: -10, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ delay: 0.55 + i * 0.08 }}
                >
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <DiamondIcon className="h-3 w-3 text-emerald-300" />
                    {x.label}
                  </span>
                  <span className="font-mono font-semibold text-emerald-300">+{x.amount} XP</span>
                </motion.li>
              ))}
            </motion.ul>

            <button
              onClick={onClose}
              className="mt-5 w-full rounded-xl bg-emerald-500/90 px-4 py-2.5 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-400"
            >
              Continue
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
