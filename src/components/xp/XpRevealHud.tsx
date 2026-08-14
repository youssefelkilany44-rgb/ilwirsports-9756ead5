/**
 * Floating HUD that (1) tells the user when an XP/badge reveal has been
 * queued but suppressed because they're on a critical flow (check-in,
 * scan, payments, checkout, auth) — it auto-dismisses the moment the
 * queue drains, and (2) exposes a hidden debug toggle for
 * prefers-reduced-motion so QA can verify the reveal degrades correctly
 * without changing the OS setting.
 *
 * The debug controls only render when `?ilwir-debug=1` is in the URL or
 * `localStorage.ilwir.debug === "1"` — invisible for normal users.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EyeOff, Zap, ZapOff } from "lucide-react";
import {
  useRevealDiagnostics,
  useReducedMotion,
  isReducedMotionForced,
  setReducedMotionForced,
  isDebugHudEnabled,
} from "./reveal-diagnostics";
import { useMotionPrefsStore } from "@/lib/motion-prefs";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export function XpRevealHud() {
  const { depth, blocked } = useRevealDiagnostics();
  const reduced = useReducedMotion();
  const [debug, setDebug] = useState(false);
  const [mounted, setMounted] = useState(false);
  const motionMode = useMotionPrefsStore((s) => s.mode);
  const setMotionMode = useMotionPrefsStore((s) => s.setMode);
  useEffect(() => {
    setDebug(isDebugHudEnabled());
    setMounted(true);
  }, []);

  const showSuppression = depth > 0 && blocked;
  const forced = isReducedMotionForced();
  // Diagnostics only. Never surface an unexplained "RM OFF" control to
  // founders or players in Lovable preview/production.
  const showQuickToggle = mounted && debug;
  const rmActive = motionMode === "reduce" || (motionMode === "auto" && reduced);
  const toggleRm = () => setMotionMode(rmActive ? "full" : "reduce");

  return (
    <div
      className="pointer-events-none fixed z-[44] flex flex-col items-start gap-2"
      style={{
        left: "var(--floating-safe-right, 0.75rem)",
        bottom:
          "var(--floating-safe-bottom, calc(72px + env(safe-area-inset-bottom, 0px) + 0.75rem))",
      }}
    >
      <AnimatePresence>
        {showSuppression && (
          <motion.div
            key="suppress"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: reduced ? 0.12 : 0.24 }}
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-emerald-400/30 bg-onyx/90 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-100 shadow-lg backdrop-blur-md"
          >
            <EyeOff className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
            <span>
              {depth === 1 ? "Reveal paused" : `${depth} reveals paused`} · resumes after this step
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {showQuickToggle && (
        <button
          type="button"
          onClick={toggleRm}
          aria-pressed={rmActive}
          aria-label={rmActive ? "Turn off reduced motion" : "Turn on reduced motion"}
          title={
            rmActive ? "Reduced motion ON — tap to restore" : "Reduced motion OFF — tap to reduce"
          }
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] shadow-md backdrop-blur-md transition ${
            rmActive
              ? "border-gold/40 bg-gold/15 text-gold"
              : "border-emerald-400/30 bg-onyx/85 text-emerald-100 hover:border-emerald-300/50"
          }`}
        >
          {rmActive ? (
            <ZapOff className="h-3 w-3" aria-hidden />
          ) : (
            <Zap className="h-3 w-3" aria-hidden />
          )}
          <span>RM {rmActive ? "on" : "off"}</span>
        </button>
      )}

      {debug && (
        <div className="pointer-events-auto flex flex-col items-end gap-1 rounded-2xl border border-pearl/15 bg-onyx/85 p-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-mist shadow-lg backdrop-blur-md">
          <div className="flex items-center gap-2 px-1 text-emerald-200">
            <DiamondIcon className="h-3 w-3" aria-hidden /> ILWIR Reveal Debug
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-full px-2 py-1 hover:bg-pearl/5">
            <input
              type="checkbox"
              checked={forced}
              onChange={(e) => setReducedMotionForced(e.target.checked)}
              className="h-3 w-3 accent-emerald-400"
            />
            <span>Force reduced motion</span>
          </label>
          <div className="px-2 text-mist/70">
            queue: {depth} · blocked: {String(blocked)} · reduced: {String(reduced)}
          </div>
        </div>
      )}
    </div>
  );
}
