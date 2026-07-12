import { useEffect, useRef } from "react";
import { toast } from "sonner";

/**
 * One-shot user-friendly hint when the venue activity-count RPC degrades.
 */
export function useVenueBadgeFallbackHint(
  rows: Array<{ venue_badge_fallback?: boolean }> | null | undefined,
) {
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current || !rows?.length) return;
    if (rows.some((r) => r.venue_badge_fallback)) {
      shown.current = true;
      toast("Venue reputation chips are taking a break.", {
        description: "We'll refresh trending and featured badges shortly.",
        duration: 4000,
      });
    }
  }, [rows]);
}

/**
 * Automatic retry: when a session list comes back with `venue_badge_fallback`
 * (activity-count RPC failed), schedule up to 3 background refetches with
 * exponential backoff (2s, 4s, 8s). Chip updates in place without a full
 * page refresh because the caller invalidates its own query/loader.
 */
export function useVenueBadgeAutoRetry(
  rows: Array<{ venue_badge_fallback?: boolean }> | null | undefined,
  refetch: () => void | Promise<unknown>,
  opts: { maxAttempts?: number; baseDelayMs?: number } = {},
) {
  const attempts = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { maxAttempts = 3, baseDelayMs = 2000 } = opts;

  useEffect(() => {
    const hasFallback = !!rows?.some((r) => r.venue_badge_fallback);
    if (!hasFallback) {
      attempts.current = 0;
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      return;
    }
    if (attempts.current >= maxAttempts) return;
    const delay = baseDelayMs * Math.pow(2, attempts.current);
    attempts.current += 1;
    timer.current = setTimeout(() => {
      void refetch();
    }, delay);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [rows, refetch, maxAttempts, baseDelayMs]);
}

/** Debug-mode toggle: enable with `?debugVenueBadges=1` in the URL. */
export function isVenueBadgeDebug(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("debugVenueBadges") === "1";
  } catch {
    return false;
  }
}
