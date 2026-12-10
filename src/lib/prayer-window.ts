/**
 * The one prayer window a session page uses.
 *
 * A player needs time to prepare before kickoff and time to pray once the
 * session ends, so the window reaches further back than it reaches forward.
 * Every surface that answers "which prayer belongs to this session" reads the
 * numbers from here. Two surfaces answering that question differently on the
 * same page is the bug this module exists to prevent.
 */
export const PRAYER_WINDOW_BEFORE_MS = 120 * 60_000; // 2h before kickoff
export const PRAYER_WINDOW_AFTER_MS = 30 * 60_000; // 30min after the end

export function sessionPrayerWindow(
  kickoffMs: number,
  endMs: number,
): { start: number; end: number } {
  const end = Number.isFinite(endMs) && endMs > kickoffMs ? endMs : kickoffMs;
  return { start: kickoffMs - PRAYER_WINDOW_BEFORE_MS, end: end + PRAYER_WINDOW_AFTER_MS };
}
