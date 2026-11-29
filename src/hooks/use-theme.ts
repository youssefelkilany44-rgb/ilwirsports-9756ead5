/**
 * useCircularWaveThemeToggle — joyful circular reveal on theme change.
 *
 * Captures the toggle click coordinates, then (when the browser supports
 * View Transitions) animates `::view-transition-new(root)` as an expanding
 * circle from that exact point — the new theme "waves" outward under the
 * user's finger. Falls back to an instant swap elsewhere. A subtle 12ms
 * haptic tick accompanies the toggle via the shared haptics helper.
 *
 * SSR-safe: every document/window access is guarded.
 */
import { useCallback } from "react";
import { haptic } from "@/lib/haptics";
import type { ThemeMode } from "@/lib/theme-prefs";

/** Injected once; styles the transition pair so only the new snapshot clips. */
const WAVE_STYLE_ID = "ilwir-theme-wave-style";
const WAVE_CSS = `
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}
/* Old theme stays put underneath; new theme expands as a circle above it. */
::view-transition-old(root) {
  z-index: 1;
}
::view-transition-new(root) {
  z-index: 2;
}
`;

function ensureWaveStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById(WAVE_STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = WAVE_STYLE_ID;
  el.textContent = WAVE_CSS;
  document.head.appendChild(el);
}

/** Max radius needed to cover the farthest viewport corner from (x, y). */
export function maxCoverRadius(x: number, y: number): number {
  if (typeof window === "undefined") return 0;
  const w = Math.max(x, window.innerWidth - x);
  const h = Math.max(y, window.innerHeight - y);
  return Math.hypot(w, h);
}

type Options = {
  /** Applies the actual class/color-scheme flip (from theme-prefs). */
  apply: (mode: ThemeMode) => void;
  next: ThemeMode;
};

export function useCircularWaveThemeToggle() {
  return useCallback(
    ({ apply, next }: Options, event?: { clientX: number; clientY: number }) => {
      // Joyful tick — respects the user's global haptics setting + cooldown.
      haptic(12);

      const x = event?.clientX ?? (typeof window !== "undefined" ? window.innerWidth / 2 : 0);
      const y = event?.clientY ?? (typeof window !== "undefined" ? window.innerHeight / 2 : 0);

      const doc = typeof document === "undefined" ? undefined : document as
        Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
      const reduced =
        typeof window !== "undefined" &&
        typeof matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Fallback: unsupported browser OR reduced-motion users get the instant,
      // calm class toggle (the existing 180ms CSS color transitions still run).
      if (!doc?.startViewTransition || reduced) {
        apply(next);
        return;
      }

      ensureWaveStyle();
      const radius = maxCoverRadius(x, y);
      doc.startViewTransition!(() => {
        apply(next);
        // Clip the NEW snapshot to a growing circle anchored at the tap point.
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          {
            duration: 480,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      });
    },
    [],
  );
}

type CircularWaveOptions = {
  apply: () => void;
  origin?: { clientX: number; clientY: number };
  duration?: number;
  easing?: string;
};

/**
 * Shared circular View Transition helper used by Luxury Barakah Gold
 * button-origin liquid-swim transitions (1150ms).
 */
export function runCircularWaveTransition({
  apply,
  origin,
  duration = 1150,
  easing = "cubic-bezier(0.16, 1, 0.3, 1)",
}: CircularWaveOptions) {
  haptic(12);

  const x = origin?.clientX ?? (typeof window !== "undefined" ? window.innerWidth / 2 : 0);
  const y = origin?.clientY ?? (typeof window !== "undefined" ? window.innerHeight / 2 : 0);

  const doc = typeof document === "undefined" ? undefined : document as
    Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  const reduced =
    typeof window !== "undefined" &&
    typeof matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!doc?.startViewTransition || reduced) {
    apply();
    return;
  }

  ensureWaveStyle();
  const radius = maxCoverRadius(x, y);
  doc.startViewTransition(() => {
    apply();
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      {
        duration,
        easing,
        pseudoElement: "::view-transition-new(root)",
      },
    );
  });
}
