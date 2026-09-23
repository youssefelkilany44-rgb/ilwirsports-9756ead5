/**
 * Small timezone helpers shared by client-facing server-function modules.
 *
 * Keep these independent from prayer-reference: importing an ordinary clock
 * helper must not load Malaysia's JAKIM state-boundary geometry into the app
 * shell.
 */

/** Compact YYYY-MM-DD in a given IANA timezone. */
export function localDateInTz(d: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/**
 * The device's own IANA zone (browser `resolvedOptions`). Never throws —
 * falls back to UTC when Intl is unavailable or reports nothing usable.
 */
export function deviceTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof tz === "string" && tz.length > 0) {
      // Probe: unknown zones must not escape (fail closed to UTC).
      Intl.DateTimeFormat(undefined, { timeZone: tz }).format(new Date(0));
      return tz;
    }
  } catch {
    /* fall through to UTC */
  }
  return "UTC";
}

/**
 * DEF-07 — browser-local calendar date key (YYYY-MM-DD).
 *
 * `new Date().toISOString().slice(0, 10)` is a UTC date, not a local one: at
 * 00:05 in Kuala Lumpur it yields YESTERDAY, so prayer schedules, cache keys
 * and once-per-day latches anchored on it all land on the wrong calendar day
 * for ~8h every morning. This helper anchors on an explicit IANA zone
 * (default: the device zone) through the same `localDateInTz` primitive the
 * server composer uses, so client and server agree on "today".
 */
export function browserLocalDateKey(now: Date = new Date(), tz?: string | null): string {
  const zone = tz && tz.length > 0 ? tz : deviceTimeZone();
  try {
    return localDateInTz(now, zone);
  } catch {
    return localDateInTz(now, "UTC");
  }
}

/** Local day-of-week (0=Sunday ... 6=Saturday) of an instant in an IANA timezone. */
export function weekdayInTz(d: Date, tz: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(d);
  const index = WEEKDAY_NAMES.indexOf(name as (typeof WEEKDAY_NAMES)[number]);
  return index >= 0 ? index : d.getUTCDay();
}

/** Local hour (0-23) of an instant in an IANA timezone. */
export function hourInTz(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const hour = parseInt(parts.find((part) => part.type === "hour")?.value ?? "", 10);
  return Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
}
