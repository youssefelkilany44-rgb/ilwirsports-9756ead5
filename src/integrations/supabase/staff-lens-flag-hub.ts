/**
 * ONE realtime subscription for the `staff_lens_enabled` feature flag, shared by
 * every mounted consumer.
 *
 * Why this exists
 * ---------------
 * `useStaffLens()` is mounted by at least ten components (StaffLensBanner,
 * StaffLensToggle, StaffLensKillSwitchCard, StaffOnly, CarouselDeniedNotice,
 * HomeFeedDiagnosticsPanel, and the debug routes). Each mount used to open its
 * OWN channel with a RANDOM topic suffix:
 *
 *     `staff-lens-flag:${user.id}:${Math.random().toString(36).slice(2, 8)}`
 *
 * The cleanup was correct, so this was not a leak — but it was N channels for
 * one table+filter, and the random suffix made it impossible for the realtime
 * client to dedupe them. That is the same shape as the notification storm that
 * was already fixed by `user-realtime-hub`: one socket drop closes every
 * channel at once, every consumer retries on its own timer, and every remount
 * re-subscribes.
 *
 * The flag is global — the filter is `key=eq.staff_lens_enabled`, so the
 * `user.id` in the old topic was doing no filtering work, only defeating
 * dedupe. One deterministic topic, ref-counted, is the whole fix.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./client";

export type StaffLensFlagStatus = "joining" | "live" | "error";
type ChangeListener = () => void;
type StatusListener = (status: StaffLensFlagStatus) => void;

const TOPIC = "staff-lens-flag";

type Entry = {
  channel: RealtimeChannel;
  refs: number;
  changes: Set<ChangeListener>;
  statuses: Set<StatusListener>;
};

let entry: Entry | null = null;

function createEntry(): Entry {
  const changes = new Set<ChangeListener>();
  const statuses = new Set<StatusListener>();
  const channel = supabase.channel(TOPIC).on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "feature_flags",
      filter: "key=eq.staff_lens_enabled",
    },
    () => changes.forEach((listener) => listener()),
  );

  const created: Entry = { channel, refs: 0, changes, statuses };
  try {
    channel.subscribe((status) => {
      const next: StaffLensFlagStatus =
        status === "SUBSCRIBED"
          ? "live"
          : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED"
            ? "error"
            : "joining";
      statuses.forEach((listener) => listener(next));
    });
  } catch {
    queueMicrotask(() => statuses.forEach((listener) => listener("error")));
  }
  return created;
}

/**
 * Subscribe to the staff-lens flag. Returns an unsubscribe function; the
 * underlying channel is torn down only when the last consumer releases it.
 *
 * The returned function is IDEMPOTENT. Without the `released` latch a second
 * call decrements the ref count again and can tear the channel down while
 * another consumer is still subscribed — a double-unsubscribe would silently
 * kill realtime for everyone else.
 */
export function subscribeStaffLensFlag(
  onChange: ChangeListener,
  onStatus?: StatusListener,
): () => void {
  if (!entry) entry = createEntry();
  const current = entry;
  current.refs += 1;
  current.changes.add(onChange);
  if (onStatus) current.statuses.add(onStatus);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (!entry) return;
    entry.changes.delete(onChange);
    if (onStatus) entry.statuses.delete(onStatus);
    entry.refs -= 1;
    if (entry.refs > 0) return;
    const closing = entry;
    entry = null;
    try {
      void Promise.resolve(supabase.removeChannel(closing.channel)).catch(() => {});
    } catch {
      /* noop */
    }
  };
}

export function __staffLensFlagHubForTests() {
  return { refs: entry?.refs ?? 0, topic: entry?.channel.topic ?? null, open: entry !== null };
}

export function __resetStaffLensFlagHubForTests() {
  if (entry) {
    try {
      void Promise.resolve(supabase.removeChannel(entry.channel)).catch(() => {});
    } catch {
      /* noop */
    }
  }
  entry = null;
}
