/**
 * Public session discovery shows just one live/next occurrence per series.
 * Already-created future occurrences remain separate durable rows for player
 * bookings, venue/payment setup, audit, and idempotency; they are not deleted.
 * This is a presentation rule only, never an attendance / booking gate.
 */
export type SeriesSession = {
  id: string;
  parent_session_id?: string | null;
  recurrence_rule?: string | null;
  start_at: string;
  end_at?: string | null;
  status?: string | null;
};

/** Returns the next cutoff at which the currently displayed recurrence might change. */
export function nextSessionSeriesBoundary<T extends SeriesSession>(
  rows: readonly T[],
  nowMs: number,
): number | null {
  let next: number | null = null;
  for (const row of rows) {
    const time = Date.parse(row.end_at ?? "");
    if ((row.parent_session_id || row.recurrence_rule) &&
        Number.isFinite(time) && time > nowMs && (next === null || time < next)) {
      next = time;
    }
  }
  return next;
}

/**
 * Reduce a session list without mutating it. A recurring parent and all its
 * children share parent_session_id (the parent uses its own id). Pick the
 * earliest non-cancelled occurrence whose end is strictly in the future.
 * Non-series sessions preserve original ordering and remain unaffected.
 *
 * For SSR, pass null to leave the server-rendered list stable; the server
 * discovery endpoint also applies this rule with its request-time clock.
 */
export function singleVisibleSeriesOccurrence<T extends SeriesSession>(
  rows: readonly T[],
  nowMs: number | null,
): T[] {
  if (nowMs === null) return [...rows];
  const winners = new Map<string, T>();
  for (const row of rows) {
    const key = row.parent_session_id ?? (row.recurrence_rule ? row.id : null);
    if (!key || row.status === "cancelled") continue;
    const end = Date.parse(row.end_at ?? "");
    const start = Date.parse(row.start_at);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= nowMs) continue;
    const existing = winners.get(key);
    const prev = existing ? Date.parse(existing.start_at) : Number.POSITIVE_INFINITY;
    if (start < prev || (start === prev && row.id < (existing?.id ?? ""))) {
      winners.set(key, row);
    }
  }
  return rows.filter((row) => {
    const key = row.parent_session_id ?? (row.recurrence_rule ? row.id : null);
    return !key || winners.get(key)?.id === row.id;
  });
}
