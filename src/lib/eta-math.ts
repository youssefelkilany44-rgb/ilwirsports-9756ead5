/**
 * Pure ETA helpers — used by the server-side prediction logic and by the
 * client-side toast/quiet-hours gating. Kept dependency-free so unit tests
 * can exercise them without touching React, Supabase, or the AI gateway.
 */

export type EtaResult = {
  etaDays: number | null;
  lowDays: number | null;
  highDays: number | null;
  perDay: number;
  stddev: number;
};

/**
 * Estimate days until a user reaches an XP target, given their recent
 * total XP, the number of days that span covers, and a per-day breakdown
 * for variability.
 *
 * Edge cases:
 *  - xpGap <= 0  → already there (etaDays=0)
 *  - recentXp <= 0 OR recentDays <= 0 OR perDay <= 0 → unknown (nulls)
 */
export function estimateEta(
  recentXp: number,
  recentDays: number,
  xpGap: number,
  dailyTotals: number[],
): EtaResult {
  if (xpGap <= 0) {
    return { etaDays: 0, lowDays: 0, highDays: 0, perDay: 0, stddev: 0 };
  }
  if (recentXp <= 0 || recentDays <= 0) {
    return { etaDays: null, lowDays: null, highDays: null, perDay: 0, stddev: 0 };
  }
  const perDay = recentXp / recentDays;
  if (perDay <= 0) {
    return { etaDays: null, lowDays: null, highDays: null, perDay: 0, stddev: 0 };
  }

  const mean = dailyTotals.length
    ? dailyTotals.reduce((a, b) => a + b, 0) / dailyTotals.length
    : perDay;
  const variance = dailyTotals.length
    ? dailyTotals.reduce((a, b) => a + (b - mean) ** 2, 0) / dailyTotals.length
    : 0;
  const stddev = Math.sqrt(variance);

  const central = Math.min(365, Math.ceil(xpGap / perDay));
  const fast = Math.max(0.0001, perDay + stddev);
  const slow = Math.max(0.0001, perDay - stddev);
  const lowDays = Math.max(0, Math.floor(xpGap / fast));
  const highDays = Math.min(365, Math.ceil(xpGap / slow));
  return { etaDays: central, lowDays, highDays, perDay, stddev };
}

// ─── Toast gating ──────────────────────────────────────────────────────────

export type ToastFrequency = "all" | "major" | "off";

export type ToastPrefs = {
  frequency: ToastFrequency;
  quietHoursEnabled: boolean;
  /** 0–23 (local hour). Quiet window starts at this hour. */
  quietStart: number;
  /** 0–23 (local hour). Quiet window ends at this hour. */
  quietEnd: number;
};

export const DEFAULT_TOAST_PREFS: ToastPrefs = {
  frequency: "all",
  quietHoursEnabled: false,
  quietStart: 22,
  quietEnd: 7,
};

/** A "major" shift is 5+ days. "all" still requires the existing 2d threshold. */
export const MIN_SHIFT_DAYS = 2;
export const MAJOR_SHIFT_DAYS = 5;

export function isInQuietHours(
  hour: number,
  start: number,
  end: number,
): boolean {
  if (start === end) return false;
  // Wraps midnight (e.g. 22 → 7)
  if (start > end) return hour >= start || hour < end;
  return hour >= start && hour < end;
}

/**
 * Reason a toast was suppressed. `null` means it fired (or no shift yet).
 *  - "reduced-motion" → user (or OS) is in reduced-motion mode
 *  - "off"            → frequency setting is "off"
 *  - "below-threshold"→ shift smaller than MIN_SHIFT_DAYS (or MAJOR for "major")
 *  - "quiet-hours"    → currently inside the user's quiet-hours window
 */
export type ToastSuppressionReason =
  | "reduced-motion"
  | "off"
  | "below-threshold"
  | "quiet-hours"
  | null;

export type ToastDecision = {
  fire: boolean;
  reason: ToastSuppressionReason;
};

/**
 * Decide whether a toast should fire for an ETA shift, and report WHY it was
 * suppressed when it doesn't. Pure — no DOM access. `now` is injectable for tests.
 */
export function evaluateToast(opts: {
  deltaDays: number;
  prefs: ToastPrefs;
  reducedMotion: boolean;
  now?: Date;
}): ToastDecision {
  const { deltaDays, prefs, reducedMotion } = opts;
  if (reducedMotion) return { fire: false, reason: "reduced-motion" };
  if (prefs.frequency === "off") return { fire: false, reason: "off" };
  const abs = Math.abs(deltaDays);
  if (abs < MIN_SHIFT_DAYS) return { fire: false, reason: "below-threshold" };
  if (prefs.frequency === "major" && abs < MAJOR_SHIFT_DAYS) {
    return { fire: false, reason: "below-threshold" };
  }
  if (prefs.quietHoursEnabled) {
    const h = (opts.now ?? new Date()).getHours();
    if (isInQuietHours(h, prefs.quietStart, prefs.quietEnd)) {
      return { fire: false, reason: "quiet-hours" };
    }
  }
  return { fire: true, reason: null };
}

/** Backwards-compatible boolean wrapper around `evaluateToast`. */
export function shouldFireToast(opts: {
  deltaDays: number;
  prefs: ToastPrefs;
  reducedMotion: boolean;
  now?: Date;
}): boolean {
  return evaluateToast(opts).fire;
}
