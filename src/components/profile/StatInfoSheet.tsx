import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import type { StatBlock } from "@/lib/athlete-stats.functions";

type Props = {
  stat: StatBlock | null;
  onClose: () => void;
};

export function StatInfoSheet({ stat, onClose }: Props) {
  return (
    <AnimatePresence>
      {stat && (
        <>
          <motion.div
            className="fixed inset-0 z-[60] bg-onyx/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-label={`${stat.label} explained`}
            className="fixed inset-x-0 bottom-0 z-[61] rounded-t-3xl border-t border-gold/30 p-6"
            style={{
              background:
                "linear-gradient(180deg, oklch(0.16 0.02 160) 0%, oklch(0.09 0.01 160) 100%)",
              boxShadow: "0 -20px 60px -20px oklch(0.78 0.17 156 / 0.35)",
            }}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 220, damping: 28 }}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gold/40" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-gold">
                  {stat.key} · {stat.label}
                </p>
                <p
                  className="mt-1 font-display text-5xl font-black text-pearl"
                  style={{ textShadow: "0 0 22px oklch(0.78 0.17 156 / 0.55)" }}
                >
                  {stat.value}
                </p>
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-background/50 text-mist hover:text-pearl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-pearl/90">{stat.tip}</p>
            <div className="mt-4 rounded-xl border border-gold/20 bg-background/40 p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-emerald-glow">
                How it&apos;s calculated
              </p>
              <p className="mt-1 text-xs text-mist">{stat.how}</p>
            </div>
            <div className="mt-5 h-2 overflow-hidden rounded-full bg-muted/40">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${stat.value}%` }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="h-full"
                style={{
                  background: "linear-gradient(90deg, var(--emerald-glow), var(--gold))",
                }}
              />
            </div>
            <div className="h-6" />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
