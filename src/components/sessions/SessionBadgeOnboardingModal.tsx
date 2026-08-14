/**
 * SessionBadgeOnboardingModal
 *
 * Shown the first time a user visits the Sessions page. Explains the
 * meaning of session badge tags so newcomers aren't confused by chips
 * like "Hot", "King Stay", or "Private". Dismissal is persisted in
 * localStorage so it never reappears.
 */
import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { SessionBadgeLegend } from "./SessionBadgeLegend";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const STORAGE_KEY = "ilwir:sessions:badge-onboarding-v1";

export function hasSeenBadgeOnboarding(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function markBadgeOnboardingSeen() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function SessionBadgeOnboardingModal() {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!hasSeenBadgeOnboarding()) {
      const t = window.setTimeout(() => setOpen(true), 400);
      return () => window.clearTimeout(t);
    }
  }, []);

  const close = React.useCallback(() => {
    markBadgeOnboardingSeen();
    setOpen(false);
  }, []);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="badge-onboarding-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] grid place-items-end bg-onyx/70 backdrop-blur-sm sm:place-items-center"
          onClick={close}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative m-3 w-full max-w-md overflow-hidden rounded-3xl bg-[var(--surface-glass)] p-5 backdrop-blur-2xl hairline-soft shadow-[0_20px_60px_-20px_rgba(0,0,0,0.6)]"
          >
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-mist hover:text-pearl"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2">
              <DiamondIcon className="h-5 w-5 text-emerald-glow" aria-hidden="true" />
              <h2 id="badge-onboarding-title" className="font-display text-lg font-bold text-pearl">
                Quick tour: session tags
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-mist">
              Every session card shows a few tags so you can spot the vibe at a glance. Here's what
              they mean — you can revisit this anytime in the legend on this page.
            </p>

            <div className="mt-4">
              <SessionBadgeLegend defaultOpen className="bg-transparent backdrop-blur-0" />
            </div>

            <button
              type="button"
              onClick={close}
              className="mt-4 w-full rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] py-2.5 text-[13px] font-semibold uppercase tracking-[0.16em] text-onyx active:scale-[0.98]"
            >
              Got it
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
