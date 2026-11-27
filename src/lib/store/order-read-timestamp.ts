/** Exact PostgreSQL/RFC3339 timestamps for operational order reads. */
const ZONED_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;

export function orderReadTimestampMicros(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const match = ZONED_TIMESTAMP.exec(value);
  if (!match) return null;
  const [, yy, mm, dd, hh, min, sec, fraction = "", zone] = match;
  const [year, month, day, hour, minute, second] = [yy, mm, dd, hh, min, sec].map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > monthDays[month] ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  )
    return null;
  if (zone !== "Z") {
    const offsetHour = Number(zone.slice(1, 3));
    const offsetMinute = Number(zone.slice(4, 6));
    if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0))
      return null;
  }
  const milliseconds = Date.parse(value);
  if (!Number.isSafeInteger(milliseconds)) return null;
  // Date.parse preserves milliseconds only. Add, rather than round away, the
  // remaining three PostgreSQL microsecond digits.
  return BigInt(milliseconds) * 1000n + BigInt(fraction.padEnd(6, "0").slice(3));
}

export function isOrderReadTimestamp(value: unknown): value is string {
  return orderReadTimestampMicros(value) !== null;
}

/** Ascending timestamp then case-normalized identity; callers reverse for newest first. */
export function compareOrderReadPosition(
  a: { created_at: string; id: string },
  b: { created_at: string; id: string },
): number {
  const left = orderReadTimestampMicros(a.created_at);
  const right = orderReadTimestampMicros(b.created_at);
  if (
    left === null ||
    right === null ||
    typeof a.id !== "string" ||
    !a.id ||
    typeof b.id !== "string" ||
    !b.id
  )
    throw new Error("Invalid order read position.");
  if (left !== right) return left > right ? 1 : -1;
  const x = a.id.toLowerCase();
  const y = b.id.toLowerCase();
  return x === y ? 0 : x > y ? 1 : -1;
}
