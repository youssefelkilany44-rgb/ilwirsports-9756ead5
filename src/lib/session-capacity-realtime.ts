/**
 * Shared realtime subscription manager for session capacity updates.
 *
 * Why this exists:
 *  - The discovery feed renders the same session card in multiple rails, so
 *    naive `supabase.channel('sp:<id>')` calls collide on topic and trigger
 *    the dreaded "cannot add `postgres_changes` callbacks ... after
 *    subscribe()" error.
 *  - Even when topics are unique, opening N channels for the same session is
 *    wasteful. We multiplex: one channel per session id, fan-out to all
 *    subscribers in-process.
 *
 * Guarantees:
 *  - `postgres_changes` handler is registered exactly once per channel.
 *  - Channel is created lazily on first subscriber and torn down when the
 *    last subscriber unsubscribes.
 *  - Each subscriber receives change + status callbacks; late subscribers
 *    immediately get the last known status.
 *  - Lightweight metrics via `track(...)` for reuse, peak fan-out, and
 *    duplicate-registration anomalies.
 */
import { supabase } from "@/integrations/supabase/client";
import { track } from "@/lib/analytics";

type Status = "joining" | "live" | "error";
type ChangeListener = () => void;
type StatusListener = (status: Status, reason?: string) => void;

type Entry = {
  channel: ReturnType<typeof supabase.channel>;
  refCount: number;
  peakRefCount: number;
  changeListeners: Set<ChangeListener>;
  statusListeners: Set<StatusListener>;
  lastStatus: Status;
  lastReason?: string;
  registered: boolean; // postgres_changes handler attached?
  subscribed: boolean; // .subscribe() called?
};

const registry = new Map<string, Entry>();

function emitStatus(entry: Entry, status: Status, reason?: string) {
  entry.lastStatus = status;
  entry.lastReason = reason;
  entry.statusListeners.forEach((l) => {
    try {
      l(status, reason);
    } catch {
      // listener errors must not break the channel
    }
  });
}

export function subscribeSessionCapacity(
  sessionId: string,
  handlers: { onChange: ChangeListener; onStatus?: StatusListener },
): () => void {
  let entry = registry.get(sessionId);

  if (!entry) {
    const channel = supabase.channel(`sp:${sessionId}`);
    entry = {
      channel,
      refCount: 0,
      peakRefCount: 0,
      changeListeners: new Set(),
      statusListeners: new Set(),
      lastStatus: "joining",
      registered: false,
      subscribed: false,
    };
    registry.set(sessionId, entry);

    // Register postgres_changes ONCE, before subscribe(). Any future
    // attempt to re-register on the same channel would throw the
    // "cannot add ... after subscribe()" error — guarded by `registered`.
    if (!entry.registered) {
      entry.channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          const e = registry.get(sessionId);
          if (!e) return;
          e.changeListeners.forEach((l) => {
            try {
              l();
            } catch {
              // ignore
            }
          });
        },
      );
      entry.registered = true;
    } else {
      // Should be impossible; instrument so we notice in production.
      track("session_card.capacity_sub_duplicate_register", {
        session_id: sessionId,
      });
    }

    entry.channel.subscribe((status) => {
      const e = registry.get(sessionId);
      if (!e) return;
      if (status === "SUBSCRIBED") {
        emitStatus(e, "live");
      } else if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        emitStatus(e, "error", status);
      }
    });
    entry.subscribed = true;
  } else {
    // Reusing an existing channel for this session — that's the goal.
    track("session_card.capacity_sub_reused", {
      session_id: sessionId,
      ref_count: entry.refCount + 1,
    });
  }

  entry.refCount += 1;
  if (entry.refCount > entry.peakRefCount) entry.peakRefCount = entry.refCount;
  entry.changeListeners.add(handlers.onChange);
  if (handlers.onStatus) {
    entry.statusListeners.add(handlers.onStatus);
    // Replay last known status to the new listener.
    try {
      handlers.onStatus(entry.lastStatus, entry.lastReason);
    } catch {
      // ignore
    }
  }

  track("session_card.capacity_sub_count", {
    session_id: sessionId,
    ref_count: entry.refCount,
    peak: entry.peakRefCount,
  });

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    const e = registry.get(sessionId);
    if (!e) return;
    e.changeListeners.delete(handlers.onChange);
    if (handlers.onStatus) e.statusListeners.delete(handlers.onStatus);
    e.refCount = Math.max(0, e.refCount - 1);
    if (e.refCount === 0) {
      try {
        supabase.removeChannel(e.channel);
      } catch {
        // ignore
      }
      registry.delete(sessionId);
      track("session_card.capacity_sub_teardown", {
        session_id: sessionId,
        peak: e.peakRefCount,
      });
    }
  };
}

/** Test helper — clears the registry without touching supabase. */
export function __resetSessionCapacityRegistryForTests() {
  registry.clear();
}
