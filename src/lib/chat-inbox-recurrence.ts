import type { ChatRow } from "@/lib/chat-inbox-projection";

export type SessionRecurrenceMeta = {
  id: string;
  parent_session_id: string | null;
  recurrence_rule: string | null;
  end_at?: string | null;
};

/**
 * Group by the explicit database series parent, NEVER by matching titles.
 * A host may independently schedule many sessions with the same name.
 * Historic sessions stay in Archive; no messages, session rows, or chats are
 * deleted. A future child remains accessible directly from its session link.
 */
export function tagRecurringSessionRows<T extends ChatRow>(
  rows: T[],
  metadata: readonly SessionRecurrenceMeta[],
): T[] {
  const byId = new Map(metadata.map((s) => [s.id, s]));
  return rows.map((row) => {
    if (row.kind !== "session") return row;
    const meta = byId.get(row.refId);
    if (!meta || (!meta.parent_session_id && !meta.recurrence_rule)) return row;
    const endMs = meta.end_at ? Date.parse(meta.end_at) : Number.NaN;
    return {
      ...row,
      recurrenceSeriesId: meta.parent_session_id ?? row.refId,
      recurrenceEndsAtMs: Number.isFinite(endMs) ? endMs : null,
    };
  });
}

/** Exactly one current-or-next conversation per explicit recurrence series.
 * A session fixture ends at end_at. The historic transcript stays accessible
 * through its normal chat grace period, but the live inbox should advance at
 * the fixture's actual end rather than waiting for the grace lock.
 */
export function nextRecurringChats<T extends ChatRow>(
  rows: readonly T[],
  now = Date.now(),
): T[] {
  const winners = new Map<string, T>();
  const priority = (row: T): number => {
    const hasEnded = row.recurrenceEndsAtMs != null && row.recurrenceEndsAtMs <= now;
    if (hasEnded) return 2;
    return row.lifecycle === "active" ? 0 : 1;
  };
  for (const row of rows) {
    if (row.kind !== "session" || !row.recurrenceSeriesId ||
      (row.lifecycle !== "upcoming" && row.lifecycle !== "active")) continue;
    const key = row.recurrenceSeriesId;
    const existing = winners.get(key);
    const rowStart = row.startAtMs ?? Number.POSITIVE_INFINITY;
    const existingStart = existing?.startAtMs ?? Number.POSITIVE_INFINITY;
    // Prefer a running fixture, then the earliest upcoming, then the most
    // recent ended fixture only if no future child can take its place.
    if (!existing || priority(row) < priority(existing) ||
      (priority(row) === priority(existing) &&
        (priority(row) === 2 ? rowStart > existingStart : rowStart < existingStart))) {
      winners.set(key, row);
    }
  }
  return rows.filter((row) => row.kind !== "session" || !row.recurrenceSeriesId ||
    (row.lifecycle !== "upcoming" && row.lifecycle !== "active") ||
    winners.get(row.recurrenceSeriesId)?.id === row.id);
}
