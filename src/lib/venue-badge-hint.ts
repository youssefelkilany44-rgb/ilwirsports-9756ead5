import { useEffect, useRef } from "react";
import { toast } from "sonner";

/**
 * One-shot user-friendly hint when the venue activity-count RPC degrades.
 * Pass any session list; if any row carries `venue_badge_fallback`, show a
 * subtle toast once per page-view. Silently ignored otherwise.
 */
export function useVenueBadgeFallbackHint(rows: Array<{ venue_badge_fallback?: boolean }> | null | undefined) {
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

/** Debug-mode toggle: enable with `?debugVenueBadges=1` in the URL. */
export function isVenueBadgeDebug(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("debugVenueBadges") === "1";
  } catch {
    return false;
  }
}
