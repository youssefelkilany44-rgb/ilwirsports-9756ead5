/**
 * Per-user preference: do we surface in-app toast notifications when the
 * session chat transitions (locked / reopened / ended / cancelled) by the
 * host? The durable system message in the transcript is unaffected — this
 * only controls the transient toast that fires alongside it.
 *
 * Persisted in localStorage so it survives reloads without a migration.
 * Default = true (legacy behavior).
 */
import { useSyncExternalStore } from "react";

const KEY = "ilwir.chat.system_notifs_enabled";
const listeners = new Set<() => void>();

function read(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const v = window.localStorage.getItem(KEY);
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setChatSystemNotifEnabled(enabled: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    /* swallow */
  }
  for (const cb of listeners) cb();
}

export function getChatSystemNotifEnabled(): boolean {
  return read();
}

export function useChatSystemNotifEnabled(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => read(),
    () => true,
  );
}
