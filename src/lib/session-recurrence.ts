/**
 * Spec 007 T039-adjacent / 022 T231 — a recurrence rule must produce a series,
 * not a single session.
 *
 * The create form offers Daily / Weekly / Biweekly / Monthly. Before this
 * module the rule was stored verbatim and exactly one session was created, so
 * the form promised a series it never made.
 *
 * The maths is pure and anchored to the first occurrence: occurrence `i` is
 * `first + i * interval`, never `previous + interval`, so a monthly series that
 * starts on the 31st clamps to the last day of a short month and returns to the
 * 31st afterwards instead of drifting.
 *
 * Series length is bounded at 8 by default (the owner's choice, 2026-10-28).
 * An unknown or empty rule yields `[]` — the caller keeps the single session it
 * already created.
 */

export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY";
export type ParsedRecurrence = { freq: RecurrenceFrequency; interval: number };

/** Total sessions in a series, including the first. */
export const DEFAULT_SERIES_LENGTH = 8;
/** Hard ceiling, so a malformed count can never write an unbounded series. */
export const MAX_SERIES_LENGTH = 52;

const DAY_MS = 86_400_000;

/**
 * Parse an iCal-style subset: `FREQ=DAILY|WEEKLY|MONTHLY` with an optional
 * `INTERVAL=n`. Anything else is unknown and yields `null`.
 */
export function parseRecurrenceRule(rule: string | null | undefined): ParsedRecurrence | null {
  if (!rule) return null;

  let freq: RecurrenceFrequency | null = null;
  let interval = 1;

  for (const part of String(rule).toUpperCase().split(";")) {
    const [rawKey, rawValue] = part.split("=");
    const key = rawKey?.trim();
    const value = rawValue?.trim();
    if (!key || !value) continue;

    if (key === "FREQ") {
      if (value === "DAILY" || value === "WEEKLY" || value === "MONTHLY") freq = value;
    } else if (key === "INTERVAL" && /^\d+$/.test(value)) {
      interval = Math.min(MAX_SERIES_LENGTH, Math.max(1, Number(value)));
    }
  }

  return freq ? { freq, interval } : null;
}

/** Add whole months, clamping the day to the target month's length. */
function addMonthsClamped(from: Date, months: number): Date {
  const year = from.getUTCFullYear();
  const month = from.getUTCMonth();
  const day = from.getUTCDate();
  const target = new Date(
    Date.UTC(
      year,
      month + months,
      1,
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds(),
      from.getUTCMilliseconds(),
    ),
  );
  const daysInTarget = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, daysInTarget));
  return target;
}

/**
 * The ISO instants of a series, first occurrence included.
 *
 * Returns `[]` when the rule is unknown or the start is unparseable.
 */
export function occurrenceStarts(
  rule: string | null | undefined,
  firstStart: string | Date,
  count: number = DEFAULT_SERIES_LENGTH,
): string[] {
  const parsed = parseRecurrenceRule(rule);
  if (!parsed) return [];

  const first = firstStart instanceof Date ? firstStart : new Date(firstStart);
  if (Number.isNaN(first.getTime())) return [];

  const total = Math.min(MAX_SERIES_LENGTH, Math.max(1, Math.trunc(count) || 1));
  const out: string[] = [first.toISOString()];

  for (let i = 1; i < total; i += 1) {
    let next: Date;
    if (parsed.freq === "DAILY") {
      next = new Date(first.getTime() + i * parsed.interval * DAY_MS);
    } else if (parsed.freq === "WEEKLY") {
      next = new Date(first.getTime() + i * parsed.interval * 7 * DAY_MS);
    } else {
      next = addMonthsClamped(first, i * parsed.interval);
    }
    out.push(next.toISOString());
  }

  return out;
}

/** Everything after the first occurrence — what the series RPC inserts. */
export function additionalOccurrenceStarts(
  rule: string | null | undefined,
  firstStart: string | Date,
  count: number = DEFAULT_SERIES_LENGTH,
): string[] {
  return occurrenceStarts(rule, firstStart, count).slice(1);
}
