/**
 * One realtime subscription per session, shared by every mounted session card.
 *
 * WHY THE GENERATION + SERIALIZED TEARDOWN
 *
 * `@supabase/supabase-js` (realtime-js) `channel(topic)` returns the EXISTING
 * channel object while it is still in the client's channel list, and
 * `removeChannel` only teardowns AFTER the async unsubscribe round-trip.
 * The old hub called `removeChannel(old)` then synchronously recreated with
 * the same topic: the recreate received the DYING channel object, bound a
 * second postgres_changes listener onto it, and subscribed a leaving
 * channel — which never reaches SUBSCRIBED. Manual Refresh therefore left
 * the card on a dead channel that silently received nothing.
 *
 * Rules now:
 *  - Teardown is serialized per session: a replacement channel is only
 *    created AFTER the previous channel's removal promise settles.
 *  - A generation counter invalidates in-flight attaches superseded by a
 *    newer reconnect/unmount, so at most one live channel exists per
 *    session (no channel proliferation, no duplicate bindings).
 *  - Listener sets are stable objects shared across generations, so cards
 *    mounted through a reconnect never miss their callbacks.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./client";

export type SessionCapacityStatus = "joining" | "live" | "error";
type ChangeListener = () => void;
type StatusListener = (status: SessionCapacityStatus) => void;

type Entry = {
  generation: number;
  channel: RealtimeChannel | null;
  refs: number;
  changes: Set<ChangeListener>;
  statuses: Set<StatusListener>;
};

const entries = new Map<string, Entry>();
/**
 * In-flight channel removals, keyed by session. Creation waits on these.
 * A record exists only while the client's teardown reports pending (a
 * thenable): a synchronous removeChannel means teardown already happened
 * and there is nothing to wait for.
 */
const removals = new Map<string, { promise: Promise<unknown>; settled: boolean }>();

function topicFor(sessionId: string): string {
  return `session-capacity:${sessionId}`;
}

function scheduleRemoval(sessionId: string, channel: RealtimeChannel | null): void {
  if (!channel) return;
  let result: unknown;
  try {
    result = supabase.removeChannel(channel);
  } catch {
    return;
  }
  if (!result || typeof (result as Promise<unknown>).then !== "function") return;
  const record = {
    promise: Promise.resolve(result).catch(() => {}),
    settled: false,
  };
  removals.set(sessionId, record);
  void record.promise.finally(() => {
    record.settled = true;
    if (removals.get(sessionId) === record) removals.delete(sessionId);
  });
}

async function attachSessionChannel(sessionId: string, entry: Entry): Promise<void> {
  const gen = entry.generation;
  const pending = removals.get(sessionId);
  if (pending && !pending.settled) {
    try {
      await pending.promise;
    } catch {
      /* teardown failure must not wedge reattach */
    }
  }
  // Superseded while waiting (newer reconnect, or the entry was released):
  // never create a second channel for this session.
  if (entries.get(sessionId) !== entry || entry.generation !== gen) return;
  if (entry.channel) return;
  let channel: RealtimeChannel;
  try {
    channel = supabase
      .channel(topicFor(sessionId))
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => entry.changes.forEach((listener) => listener()),
      );
  } catch {
    queueMicrotask(() => entry.statuses.forEach((listener) => listener("error")));
    return;
  }
  if (entries.get(sessionId) !== entry || entry.generation !== gen) {
    // Lost the race while binding: drop the orphan before it subscribes.
    scheduleRemoval(sessionId, channel);
    return;
  }
  entry.channel = channel;
  try {
    channel.subscribe((status) => {
      const next: SessionCapacityStatus =
        status === "SUBSCRIBED"
          ? "live"
          : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED"
            ? "error"
            : "joining";
      entry.statuses.forEach((listener) => listener(next));
    });
  } catch {
    queueMicrotask(() => entry.statuses.forEach((listener) => listener("error")));
  }
}

function ensureAttached(sessionId: string, entry: Entry): void {
  if (entry.channel) return;
  void attachSessionChannel(sessionId, entry);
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
    entry = { generation: 0, channel: null, refs: 0, changes: new Set(), statuses: new Set() };
    entries.set(sessionId, entry);
  }
  entry.refs += 1;
  entry.changes.add(onChange);
  entry.statuses.add(onStatus);
  ensureAttached(sessionId, entry);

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
    // Invalidate any in-flight attach for the released generation so it can
    // never resurrect a channel nobody holds. (Only on full release: with
    // remaining refs an in-flight attach must be allowed to land.)
    current.generation += 1;
    scheduleRemoval(sessionId, current.channel);
    current.channel = null;
  };
}

/**
 * Recycle the shared channel (manual Refresh, error recovery) WITHOUT
 * touching refs or listener sets: every mounted card keeps its subscription
 * and resumes on the replacement channel. Safe to call when nothing is
 * attached (a pending attach already covers it).
 */
export function reconnectSessionCapacity(sessionId: string) {
  const entry = entries.get(sessionId);
  if (!entry) return;
  entry.generation += 1;
  const old = entry.channel;
  entry.channel = null;
  scheduleRemoval(sessionId, old);
  entry.statuses.forEach((listener) => listener("joining"));
  void attachSessionChannel(sessionId, entry);
}

export function __sessionCapacityHubForTests() {
  return { size: entries.size, refs: (sessionId: string) => entries.get(sessionId)?.refs ?? 0 };
}

export function __resetSessionCapacityHubForTests() {
  for (const [sessionId, entry] of entries) {
    entry.generation += 1;
    scheduleRemoval(sessionId, entry.channel);
    entry.channel = null;
  }
  entries.clear();
  removals.clear();
}
