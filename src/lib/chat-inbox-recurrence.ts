import type { ChatRow } from "@/lib/chat-inbox-projection";

export type SessionRecurrenceMeta = {
  id: string;
  parent_session_id: string | null;
  recurrence_rule: string | null;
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
    return { ...row, recurrenceSeriesId: meta.parent_session_id ?? row.refId };
  });
}

/** Exactly one current-or-next conversation per explicit recurrence series. */
export function nextRecurringChats<T extends ChatRow>(rows: readonly T[]): T[] {
  const winners = new Map<string, T>();
  for (const row of rows) {
    if (row.kind !== "session" || !row.recurrenceSeriesId ||
      (row.lifecycle !== "upcoming" && row.lifecycle !== "active")) continue;
    const key = row.recurrenceSeriesId;
    const existing = winners.get(key);
    const rowStart = row.startAtMs ?? Number.POSITIVE_INFINITY;
    const existingStart = existing?.startAtMs ?? Number.POSITIVE_INFINITY;
    // The current session (active) takes priority over its future children.
    if (!existing || (row.lifecycle === "active" && existing.lifecycle !== "active") ||
        (row.lifecycle === existing.lifecycle && rowStart < existingStart) ||
        (existing.lifecycle !== "active" && rowStart < existingStart)) winners.set(key, row);
  }
  return rows.filter((row) => row.kind !== "session" || !row.recurrenceSeriesId ||
    (row.lifecycle !== "upcoming" && row.lifecycle !== "active") ||
    winners.get(row.recurrenceSeriesId)?.id === row.id);
}
