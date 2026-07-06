/**
 * manage-session-log
 *
 * Tiny in-memory ring buffer that records the sequence of manage-session
 * events on the client — lock mutations, realtime payloads on `sessions`,
 * and cache patches — so an admin can open the debug drawer inside the
 * session detail page and read exactly what happened, in order, when a
 * host reports "lock ejected me" or "chip didn't update".
 *
 * Not persisted. Not shipped anywhere. Cleared on hard refresh.
 * Safe for production: writes are cheap, reads are lazy, subscribers
 * are only wired inside the admin drawer.
 */

export type ManageSessionLogKind =
  | "lock:mutate"
  | "lock:success"
  | "lock:error"
  | "realtime:sessions"
  | "cache:patch"
  | "cache:invalidate"
  | "lock:retry-after-not-found";

export type ManageSessionLogEntry = {
  id: string;
  ts: number;
  sessionId: string;
  kind: ManageSessionLogKind;
  detail?: Record<string, unknown> | null;
};

const MAX = 200;
const buffer: ManageSessionLogEntry[] = [];
const listeners = new Set<() => void>();

function nextId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function logManageSession(
  sessionId: string,
  kind: ManageSessionLogKind,
  detail?: Record<string, unknown> | null,
) {
  buffer.push({ id: nextId(), ts: Date.now(), sessionId, kind, detail: detail ?? null });
  if (buffer.length > MAX) buffer.splice(0, buffer.length - MAX);
  for (const cb of listeners) {
    try { cb(); } catch { /* subscriber isolation */ }
  }
}

export function getManageSessionLog(sessionId?: string): ManageSessionLogEntry[] {
  const arr = sessionId ? buffer.filter((e) => e.sessionId === sessionId) : buffer.slice();
  return arr.slice().reverse();
}

export function clearManageSessionLog(sessionId?: string) {
  if (!sessionId) {
    buffer.length = 0;
  } else {
    for (let i = buffer.length - 1; i >= 0; i--) {
      if (buffer[i].sessionId === sessionId) buffer.splice(i, 1);
    }
  }
  for (const cb of listeners) {
    try { cb(); } catch { /* subscriber isolation */ }
  }
}

export function subscribeManageSessionLog(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
