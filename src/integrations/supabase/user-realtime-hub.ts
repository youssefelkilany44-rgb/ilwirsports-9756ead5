/**
 * userRealtimeHub — ONE Supabase realtime channel per user, app-wide.
 *
 * Why: telemetry recorded tens of thousands of `Realtime subscription
 * CLOSED` + `CHANNEL_ERROR` events on `notifications` and
 * `notification_history`. Five independent subscribers (root toast hook,
 * TopBar bell, useUnreadNotifications×2, per-card channels) each created
 * their own channel with random topic suffixes; when the shared socket
 * dropped (network idle, mobile standby, auth-token rotation), every
 * channel closed at once, each retried on its own timer, and every remount
 * re-subscribed — a reconnect storm that amplified into the logs.
 *
 * The fix: exactly ONE channel per user for the two notification tables.
 * Consumers register callbacks against the hub; nobody opens their own
 * channel for these tables anymore. Reconnect/backoff/toast UX lives in ONE
 * place — useRealtimeNotifications (mounted once from __root) drives the
 * retry timer and calls resyncUserRealtimeHub; every other consumer only
 * listens.
 *
 * Message shape is the raw postgres_changes payload — unchanged from what
 * call sites already consumed.
 *
 * NOTE: this hub covers notifications tables only. Presence/chat channels
 * (per-conversation topics) are intentionally NOT merged here — different
 * lifetime, different filters, and they must not share retry state.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./client";

export type RealtimeStatus = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";

type NotifInsertListener = (payload: { new: Record<string, unknown> }) => void;
type NotifUpdateListener = (payload: { old: Record<string, unknown>; new: Record<string, unknown> }) => void;
type NotifDeleteListener = (payload: { old: Record<string, unknown> }) => void;
type StatusListener = (status: RealtimeStatus, err?: Error) => void;

export type Hub = {
  onNotificationsInsert: Set<NotifInsertListener>;
  onNotificationsUpdate: Set<NotifUpdateListener>;
  onNotificationsDelete: Set<NotifDeleteListener>;
  onHistoryInsert: Set<NotifInsertListener>;
  onHistoryUpdate: Set<NotifUpdateListener>;
  onHistoryDelete: Set<NotifDeleteListener>;
  onStatus: Set<StatusListener>;
};

function createHub(): Hub {
  return {
    onNotificationsInsert: new Set(),
    onNotificationsUpdate: new Set(),
    onNotificationsDelete: new Set(),
    onHistoryInsert: new Set(),
    onHistoryUpdate: new Set(),
    onHistoryDelete: new Set(),
    onStatus: new Set(),
  };
}

/**
 * Live hubs keyed by user id. Keyed (not module-singleton) so a same-session
 * user switch re-subscribes cleanly and tests can exercise isolation.
 * The map holds at most one entry in practice (one signed-in user).
 */
type HubEntry = { hub: Hub; refCount: number; channel: RealtimeChannel | null };
const hubs = new Map<string, HubEntry>();

const TOPIC = (userId: string) => `user-notif-hub:${userId}`;

function bindHub(channel: RealtimeChannel, userId: string, entry: HubEntry) {
  const { hub } = entry;
  const isCurrent = () => hubs.get(userId) === entry && entry.channel === channel;
  try {
    channel
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          hub.onNotificationsInsert.forEach((fn) => {
            if (!isCurrent()) return;
            try { fn(payload); } catch {}
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          hub.onNotificationsUpdate.forEach((fn) => {
            if (!isCurrent()) return;
            try { fn(payload); } catch {}
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          hub.onNotificationsDelete.forEach((fn) => {
            if (!isCurrent()) return;
            try { fn(payload); } catch {}
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notification_history", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          hub.onHistoryInsert.forEach((fn) => {
            if (!isCurrent()) return;
            try { fn(payload); } catch {}
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notification_history", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          hub.onHistoryUpdate.forEach((fn) => {
            if (!isCurrent()) return;
            try { fn(payload); } catch {}
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "notification_history", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          hub.onHistoryDelete.forEach((fn) => {
            if (!isCurrent()) return;
            try { fn(payload); } catch {}
          });
        },
      )
      .subscribe((status, err) => {
        hub.onStatus.forEach((fn) => {
          if (!isCurrent()) return;
          try { fn(status as RealtimeStatus, err); } catch {}
        });
      });
  } catch {
    /* Sync setup failure — the hub stays registered; consumers keep
       rendering from their normal queries. resyncUserRealtimeHub retries. */
  }
}

function teardownEntry(entry: HubEntry) {
  const toRemove = entry.channel;
  entry.channel = null;
  if (!toRemove) return;
  try {
    void Promise.resolve(supabase.removeChannel(toRemove)).catch(() => {});
  } catch {}
}

/**
 * Acquire the user's hub. First consumer creates the channel; later
 * consumers share it.
 *
 * Returns the shared hub AND an idempotent release function. The release
 * function has a per-consumer `released` latch — calling it twice is a
 * no-op. This prevents a double-unsubscribe (e.g. React strict-mode cleanup
 * + auth-state-change cleanup) from tearing the shared channel down while
 * other consumers are still subscribed.
 */
export function acquireUserRealtimeHub(userId: string): { hub: Hub; release: () => void } {
  let entry = hubs.get(userId);
  if (!entry) {
    const hub = createHub();
    // Deterministic topic (NO random suffix): the hub is the single owner of
    // this subscription, so a resync after a drop reuses the same topic and
    // Supabase joins once. Uniqueness across users is the user id.
    const channel = supabase.channel(TOPIC(userId));
    entry = { hub, refCount: 0, channel };
    hubs.set(userId, entry);
    bindHub(channel, userId, entry);
  }
  entry.refCount += 1;

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const current = hubs.get(userId);
    if (current !== entry) return;
    current.refCount -= 1;
    if (current.refCount > 0) return;
    teardownEntry(current);
    hubs.delete(userId);
  };

  return { hub: entry.hub, release };
}

/** Resubscribe the hub's channel after a drop. The backoff owner
 *  (useRealtimeNotifications, mounted once in __root) calls this on its
 *  single retry timer — one reconnection, not N. */
export function resyncUserRealtimeHub(userId: string) {
  const entry = hubs.get(userId);
  if (!entry) return;
  teardownEntry(entry);
  const channel = supabase.channel(TOPIC(userId));
  entry.channel = channel;
  bindHub(channel, userId, entry);
}

/**
 * @deprecated Use the `release()` function returned by acquireUserRealtimeHub().
 * This standalone function has no per-consumer latch; a buggy caller can
 * decrement the ref count multiple times and silently kill the channel for
 * every other subscriber.
 */
export function releaseUserRealtimeHub(userId: string) {
  const entry = hubs.get(userId);
  if (!entry) return;
  entry.refCount -= 1;
  if (entry.refCount > 0) return;
  teardownEntry(entry);
  hubs.delete(userId);
}

/** Test-only: inspect hub registry state. */
export function __hubRegistryForTests() {
  return { size: hubs.size };
}

/** Test-only: tear down every hub (channel removal + registry clear).
 *  Production code never calls this — the app always releases per user. */
export function __resetUserRealtimeHubsForTests() {
  for (const entry of hubs.values()) {
    teardownEntry(entry);
  }
  hubs.clear();
}
