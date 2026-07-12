/**
 * Tiny event bus + prefs helpers shared by XpRealtimeWatcher and the
 * XpRevealHud. Kept framework-free so both a background component and a
 * UI chip can stay in sync without prop drilling.
 */
import { useEffect, useState } from "react";

const QUEUE_EVT = "ilwir:xp-reveal-queue";
const REDUCE_KEY = "ilwir.reduce-motion.override";
const DEBUG_KEY = "ilwir.debug";

let queueDepth = 0;
let blocked = false;

export function publishRevealState(depth: number, isBlocked: boolean) {
  queueDepth = depth;
  blocked = isBlocked;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(QUEUE_EVT, { detail: { depth, blocked: isBlocked } }));
  }
}

export function useRevealDiagnostics() {
  const [state, setState] = useState({ depth: queueDepth, blocked });
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { depth: number; blocked: boolean };
      setState({ depth: d.depth, blocked: d.blocked });
    };
    window.addEventListener(QUEUE_EVT, on);
    return () => window.removeEventListener(QUEUE_EVT, on);
  }, []);
  return state;
}

export function isReducedMotionForced(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(REDUCE_KEY) === "1";
  } catch {
    return false;
  }
}
export function setReducedMotionForced(on: boolean) {
  try {
    window.localStorage.setItem(REDUCE_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event("ilwir:reduce-motion-changed"));
}
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (isReducedMotionForced()) return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
export function useReducedMotion(): boolean {
  // SSR-safe: always start `false` so the server-rendered tree matches the
  // first client render. The real preference is applied on mount, avoiding
  // React hydration attribute mismatches on framer-motion nodes.
  const [r, setR] = useState<boolean>(false);
  useEffect(() => {
    setR(prefersReducedMotion());
    const on = () => setR(prefersReducedMotion());
    window.addEventListener("ilwir:reduce-motion-changed", on);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", on);
    return () => {
      window.removeEventListener("ilwir:reduce-motion-changed", on);
      mq?.removeEventListener?.("change", on);
    };
  }, []);
  return r;
}

export function isDebugHudEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.localStorage.getItem(DEBUG_KEY) === "1") return true;
  } catch {
    /* ignore */
  }
  return /[?&]ilwir-debug=1\b/.test(window.location.search);
}
