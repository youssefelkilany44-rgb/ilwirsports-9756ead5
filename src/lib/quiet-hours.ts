/**
 * Pure quiet-hours evaluation for session email dispatch.
 *
 * A recipient's quiet window (profiles.notif_quiet_start / notif_quiet_end,
 * stored as "HH:MM") is their LOCAL wall clock. The dispatcher runs server-side,
 * where `new Date().getHours()` is the host's timezone (UTC in production), so
 * comparing a UTC "now" against a KL-local window inverted the feature for
 * Malaysian users: night-time emails slipped through and daytime emails were
 * suppressed. We evaluate "now" in the venue/app timezone (KL) instead.
 *
 * Pure + tz-parameterised so it can be unit-tested without a clock or Supabase.
 */
export const QUIET_HOURS_TZ = "Asia/Kuala_Lumpur";

/** Minutes since local midnight (0–1439) for an instant in a given IANA zone. */
export function minutesOfDayInTz(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const h = parseInt(parts.find((p) => p.type === "hour")?.value ?? "", 10);
  const m = parseInt(parts.find((p) => p.type === "minute")?.value ?? "", 10);
  const hh = Number.isFinite(h) ? ((h % 24) + 24) % 24 : 0;
  const mm = Number.isFinite(m) ? ((m % 60) + 60) % 60 : 0;
  return hh * 60 + mm;
}

function parseHhMm(s: string): number | null {
  const [h, m] = s.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return ((h ?? 0) % 24) * 60 + ((m ?? 0) % 60);
}

/**
 * True when `now` (evaluated in `tz`) falls inside the [start, end) quiet window.
 * Handles windows that wrap past midnight (e.g. 22:00 → 07:00).
 */
export function isInQuietHours(
  start?: string | null,
  end?: string | null,
  now: Date = new Date(),
  tz: string = QUIET_HOURS_TZ,
): boolean {
  if (!start || !end) return false;
  const a = parseHhMm(start);
  const b = parseHhMm(end);
  if (a === null || b === null || a === b) return false;
  const cur = minutesOfDayInTz(now, tz);
  return a < b ? cur >= a && cur < b : cur >= a || cur < b;
}
