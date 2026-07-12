/**
 * One-shot champion / season celebration moment.
 * Reduced-motion gated per ILWIR motion policy:
 *  - Respects `prefers-reduced-motion: reduce`
 *  - Plays exactly once per (storageKey) via localStorage; no loops, no ambient pulses
 *  - Fires only when `when === true`; safe to mount unconditionally
 */
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";

interface Props {
  when: boolean;
  storageKey: string;
  title: string;
  subtitle?: string;
  /** Auto-dismiss in ms after appearance. Default 4200. */
  durationMs?: number;
  /** Fires exactly once, when the celebration first appears (or would appear
   *  under reduced-motion). Use to persist a server-side "seen" flag. */
  onShown?: () => void;
}

export function ChampionCelebration({
  when,
  storageKey,
  title,
  subtitle,
  durationMs = 4200,
  onShown,
}: Props) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!when || typeof window === "undefined") return;
    try {
      if (window.localStorage.getItem(storageKey) === "1") return;
    } catch {
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      /* noop */
    }
    onShown?.();
    if (reduced) return; // honored: no animation, no overlay
    setShow(true);
    const t = window.setTimeout(() => setShow(false), durationMs);
    return () => window.clearTimeout(t);
  }, [when, storageKey, durationMs, onShown]);

  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-6 z-[100] mx-auto flex max-w-sm justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-gold/40 bg-card/95 px-4 py-3 shadow-2xl shadow-gold/20 backdrop-blur-md">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-gold/15 text-gold">
          <Trophy className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-pearl">{title}</p>
          {subtitle ? <p className="truncate text-[11px] text-mist">{subtitle}</p> : null}
        </div>
      </div>
    </div>
  );
}
