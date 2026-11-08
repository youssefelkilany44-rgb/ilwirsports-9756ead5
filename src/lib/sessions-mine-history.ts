/**
 * A history entitlement outage must not hide the active/hosted games bucket.
 * Never infer a paid tier from missing membership evidence.
 */
export function scopeMySessionHistory<T extends { start_at: string }>(args: {
  completed: T[];
  archived: T[];
  historyAvailable: boolean;
  hasFullHistory: boolean;
  now: number;
  historyDays: number;
}): { completedScoped: T[]; archivedScoped: T[]; historyTruncated: boolean } {
  const { completed, archived, historyAvailable, hasFullHistory, now, historyDays } = args;
  if (!historyAvailable) return { completedScoped: [], archivedScoped: [], historyTruncated: false };
  if (hasFullHistory) return { completedScoped: completed, archivedScoped: archived, historyTruncated: false };
  const cutoffMs = now - historyDays * 24 * 60 * 60 * 1000;
  const inWindow = (row: T) => Date.parse(row.start_at) >= cutoffMs;
  const completedScoped = completed.filter(inWindow);
  const archivedScoped = archived.filter(inWindow);
  return {
    completedScoped,
    archivedScoped,
    historyTruncated: completedScoped.length !== completed.length || archivedScoped.length !== archived.length,
  };
}

/**
 * Preserve all of the current host's own historical sessions for re-hosting,
 * even if joined-player history is tier-limited or the entitlement lookup
 * temporarily fails. Never expand history for somebody else's session.
 */
export function includeOwnedSessionHistory<T extends { id: string; is_host?: boolean }>(
  permitted: readonly T[],
  all: readonly T[],
): T[] {
  const byId = new Map(permitted.map((row) => [row.id, row]));
  for (const row of all) {
    if (row.is_host === true) byId.set(row.id, row);
  }
  return [...byId.values()];
}
