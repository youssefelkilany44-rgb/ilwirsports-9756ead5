import { AnimatePresence, motion } from "framer-motion";
import { RefreshCw, ShieldCheck, X } from "lucide-react";
import { usePwaUpdate } from "@/hooks/use-pwa-update";
import { useMotionPreference } from "@/hooks/use-motion-preference";

/**
 * "New version available" prompt. Static-premium per project motion policy —
 * one-shot reveal sweep on mount only (no idle loops), gated on reduced
 * motion. Memory: mem://design/motion-policy.md.
 */
export function PwaUpdateSheet() {
  const { available, update, dismiss, config } = usePwaUpdate();
  const { reduced } = useMotionPreference();

  return (
    <AnimatePresence>
      {available && (
        <>
          <motion.div
            key="update-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[122] bg-black/70 backdrop-blur-md"
            onClick={dismiss}
          />
          <motion.div
            key="update-sheet"
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="fixed inset-x-0 bottom-0 z-[123] mx-auto max-w-md px-3 pb-[max(env(safe-area-inset-bottom),16px)]"
            role="dialog"
            aria-modal="true"
            aria-label="New version available"
          >
            <div
              className="relative overflow-hidden rounded-3xl border border-emerald-400/30 bg-gradient-to-b from-emerald-500/[0.08] to-black/90 p-5 backdrop-blur-md"
              style={{
                boxShadow:
                  "0 0 0 1px rgba(16,185,129,0.18) inset, 0 30px 60px -30px rgba(16,185,129,0.45), 0 -10px 60px -20px rgba(212,175,55,0.25)",
              }}
            >
              {/* One-shot emerald sweep — plays once on mount, then static.
                  Reduced-motion users get the static surface. */}
              {!reduced && (
                <motion.div
                  aria-hidden
                  initial={{ x: "-120%", opacity: 0.0 }}
                  animate={{ x: "120%", opacity: [0, 0.55, 0] }}
                  transition={{ duration: 1.2, ease: "easeInOut" }}
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent"
                />
              )}
              <div
                aria-hidden
                className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-emerald-400/25 blur-3xl"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute -bottom-20 right-0 h-40 w-40 rounded-full bg-amber-300/15 blur-3xl"
              />

              <button
                onClick={dismiss}
                aria-label="Dismiss update"
                className="absolute right-3 top-3 rounded-full bg-white/5 p-2 text-white/70 hover:bg-white/10"
              >
                <X size={16} />
              </button>

              <div className="relative flex items-center gap-3">
                <motion.div
                  initial={{ scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", damping: 14 }}
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-2 ring-emerald-400/40"
                >
                  <ShieldCheck className="h-6 w-6" />
                </motion.div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-300">
                    Update available
                  </p>
                  <h2 className="mt-0.5 truncate font-display text-base font-bold text-white">
                    {config.update_title}
                  </h2>
                  <p className="mt-0.5 line-clamp-2 text-xs text-white/70">
                    {config.update_subtitle}
                  </p>
                </div>
              </div>

              <div className="relative mt-5 space-y-2">
                <button
                  onClick={update}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-4 py-3.5 font-bold text-emerald-950 shadow-[0_10px_30px_-10px_rgba(16,185,129,0.6)] transition active:scale-[0.98]"
                >
                  <RefreshCw className="h-4 w-4" />
                  Update Now
                </button>
                <button
                  onClick={dismiss}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm font-medium text-white/85 hover:bg-white/[0.08]"
                >
                  Later
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
