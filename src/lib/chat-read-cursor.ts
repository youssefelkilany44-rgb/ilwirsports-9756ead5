/** Compare database timestamps without losing PostgreSQL's microsecond precision. */
export function readCursorMicros(value: string): bigint | null {
  const match = value.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/);
  const milliseconds = Date.parse(value);
  if (!match || !Number.isFinite(milliseconds)) return null;
  const fraction = (match[1] ?? "").padEnd(6, "0");
  return BigInt(milliseconds) * 1000n + BigInt(fraction.slice(3));
}

export function latestReadCursor(a: string | null, b: string | null): string | null {
  const am = a ? readCursorMicros(a) : null;
  const bm = b ? readCursorMicros(b) : null;
  if (bm === null) return am === null ? null : a;
  return am === null || bm > am ? b : a;
}

export function mergeReadCursors(current: Record<string, string>, incoming: Record<string, string>): Record<string, string> {
  const result = { ...current };
  for (const [actor, at] of Object.entries(incoming)) {
    const latest = latestReadCursor(result[actor] ?? null, at);
    if (latest !== null) result[actor] = latest;
  }
  return result;
}

export function isReadThrough(cursor: string | null, messageAt: string): boolean {
  const read = cursor ? readCursorMicros(cursor) : null;
  const message = readCursorMicros(messageAt);
  return read !== null && message !== null && read >= message;
}
