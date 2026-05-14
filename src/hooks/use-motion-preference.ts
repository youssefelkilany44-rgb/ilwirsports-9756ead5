import { useReducedMotion } from "framer-motion";
import { resolveReducedMotion, useMotionPrefsStore, type MotionMode } from "@/lib/motion-prefs";

/**
 * Single source of truth for "should I reduce motion right now?".
 *
 * Combines the user's manual override (settings on /rewards) with the OS
 * `prefers-reduced-motion` setting. Use this everywhere instead of calling
 * framer-motion's `useReducedMotion()` directly so the manual toggle reaches
 * every animated surface (atmosphere, celebrations, ETA toasts, etc.).
 */
export function useMotionPreference(): {
  reduced: boolean;
  mode: MotionMode;
  osPrefersReduced: boolean;
} {
  const os = !!useReducedMotion();
  const mode = useMotionPrefsStore((s) => s.mode);
  return { reduced: resolveReducedMotion(mode, os), mode, osPrefersReduced: os };
}
