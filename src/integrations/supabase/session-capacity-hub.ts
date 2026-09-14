/** One realtime subscription per session, shared by every mounted session card. */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./client";

export type SessionCapacityStatus = "joining" | "live" | "error";
type ChangeListener = () => void;
type StatusListener = (status: SessionCapacityStatus) => void;

type Entry = {
  channel: RealtimeChannel;
  refs: number;
  changes: Set<ChangeListener>;
  statuses: Set<StatusListener>;
};

const entries = new Map<string, Entry>();

function createEntry(
  sessionId: string,
  changes = new Set<ChangeListener>(),
  statuses = new Set<StatusListener>(),
): Entry {
  const channel = supabase
    .channel(`session-capacity:${sessionId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "session_participants",
        filter: `session_id=eq.${sessionId}`,
      },
      () => changes.forEach((listener) => listener()),
    );

  const entry = { channel, refs: 0, changes, statuses };
  try {
    channel.subscribe((status) => {
      const next: SessionCapacityStatus =
        status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED" ? "error" : "joining";
      statuses.forEach((listener) => listener(next));
    });
  } catch {
    queueMicrotask(() => statuses.forEach((listener) => listener("error")));
  }
  return entry;
}

/**
 * Subscribe to a session's capacity changes. Returns an unsubscribe function;
 * the channel is torn down only when the last consumer releases it.
 *
 * The returned function is IDEMPOTENT. Without the `released` latch a second
 * call decrements the ref count again and can tear the shared channel down
 * while other cards for the same session are still subscribed.
 */
export function subscribeSessionCapacity(
  sessionId: string,
  onChange: ChangeListener,
  onStatus: StatusListener,
): () => void {
  let entry = entries.get(sessionId);
  if (!entry) {
    entry = createEntry(sessionId);
    entries.set(sessionId, entry);
  }
  entry.refs += 1;
  entry.changes.add(onChange);
  entry.statuses.add(onStatus);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = entries.get(sessionId);
    if (!current) return;
    current.changes.delete(onChange);
    current.statuses.delete(onStatus);
    current.refs -= 1;
    if (current.refs > 0) return;
    entries.delete(sessionId);
    try {
      void Promise.resolve(supabase.removeChannel(current.channel)).catch(() => {});
    } catch {}
  };
}

export function reconnectSessionCapacity(sessionId: string) {
  const current = entries.get(sessionId);
  if (!current) return;
  const changes = current.changes;
  const statuses = current.statuses;
  const refs = current.refs;
  try {
    void Promise.resolve(supabase.removeChannel(current.channel)).catch(() => {});
  } catch {}
  // Pass the existing listener sets into the channel callbacks. Assigning the
  // sets after createEntry() would leave the new callback closures pointing at
  // empty sets, so reconnects would silently stop notifying mounted cards.
  const replacement = createEntry(sessionId, changes, statuses);
  replacement.refs = refs;
  entries.set(sessionId, replacement);
}

export function __sessionCapacityHubForTests() {
  return { size: entries.size, refs: (sessionId: string) => entries.get(sessionId)?.refs ?? 0 };
}

export function __resetSessionCapacityHubForTests() {
  for (const entry of entries.values()) {
    try {
      void Promise.resolve(supabase.removeChannel(entry.channel)).catch(() => {});
    } catch {}
  }
  entries.clear();
}
