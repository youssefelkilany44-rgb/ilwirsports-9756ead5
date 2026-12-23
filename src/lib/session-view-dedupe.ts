/**
 * In-process dedupe for `session_views` telemetry.
 *
 * getSessionDetail used to insert a session_views row and AWAIT it on every
 * detail view — a blocking round-trip added to the slowest page in the app and
 * a new row per re-render/reload. Analytics consumes these rows per user per
 * day (admin DAU/WAU/MAU, engagement score, last-active, "browsed but never
 * booked"), so one row per viewer+session per 30 minutes keeps every signal
 * intact while collapsing reload storms.
 *
 * The map is process/isolate local (one Cloudflare Worker isolate per deploy),
 * so dedupe is best-effort and never a correctness dependency. The cap bounds
 * memory.
 */
export const SESSION_VIEW_DEDUPE_WINDOW_MS = 30 * 60 * 1000;
export const SESSION_VIEW_DEDUPE_MAX_ENTRIES = 5_000;

const lastRecordedAt = new Map<string, number>();

/**
 * True when this viewer+session has not been recorded inside the dedupe
 * window. Marks it recorded before returning true.
 */
export function claimSessionView(viewerId: string, sessionId: string, now = Date.now()): boolean {
  const key = `${viewerId}:${sessionId}`;
  const previous = lastRecordedAt.get(key);
  if (previous !== undefined && now - previous < SESSION_VIEW_DEDUPE_WINDOW_MS) return false;
  if (previous !== undefined) lastRecordedAt.delete(key);
  if (lastRecordedAt.size >= SESSION_VIEW_DEDUPE_MAX_ENTRIES) {
    const oldest = lastRecordedAt.keys().next().value;
    if (oldest !== undefined) lastRecordedAt.delete(oldest);
  }
  lastRecordedAt.set(key, now);
  return true;
}

export function __resetSessionViewDedupeForTests() {
  lastRecordedAt.clear();
}
