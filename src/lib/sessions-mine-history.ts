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
