/**
 * Live unread notification count for the current user.
 *
 * Source of truth: `notification_history` rows where `opened_at IS NULL`.
 * Seeded with a HEAD count on mount, then incremented in realtime as new
 * rows arrive and decremented when a row is marked opened.
 *
 * Returns `{ count, hasUnread, reset }`. `reset` lets callers refresh after
 * marking everything as read.
 */
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { reportClientError } from "@/lib/error-reporter";

export function useUnreadNotifications() {
  const userId = useUserId();
  const [count, setCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const refetch = useCallback(async () => {
    if (!userId) {
      setCount(0);
      setLoaded(true);
      return;
    }
    const { count: c } = await supabase
      .from("notification_history")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("opened_at", null);
    setCount(c ?? 0);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setCount(0);
      setLoaded(true);
      return;
    }
    (async () => {
      const { count: c } = await supabase
        .from("notification_history")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("opened_at", null);
      if (!cancelled) {
        setCount(c ?? 0);
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Track the live channel instance so cleanup removes *exactly* what this
  // effect created — never a stale reference from a prior StrictMode mount.
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    if (!userId) return;
    // Unique per effect-run so React StrictMode's double-mount can never
    // re-grab a still-subscribed channel and trigger
    // "cannot add `postgres_changes` callbacks ... after `subscribe()`".
    const nonce =
      (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36)).slice(0, 8);
    const topic = `unread-notifs:${userId}:${nonce}`;

    // Runtime guard: if a channel with this exact topic already exists in
    // the Supabase client registry, do NOT call .on() on it again — report
    // the collision and bail. With the nonce this should never fire; the
    // guard exists to make the failure mode observable, not silent.
    const existing = supabase.getChannels().find((c) => c.topic === `realtime:${topic}` || c.topic === topic);
    if (existing) {
      void reportClientError({
        source: "use-unread-notifications",
        message: "Skipped duplicate realtime subscribe (channel already exists)",
        context: { action: "subscribe-guard", topic, userId, critical: false },
      });
      return;
    }

    const ch = supabase
      .channel(topic)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notification_history", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          if (payload?.new?.opened_at == null) setCount((c) => c + 1);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notification_history", filter: `user_id=eq.${userId}` },
        (payload: any) => {
          const before = payload?.old?.opened_at;
          const after = payload?.new?.opened_at;
          if (before == null && after != null) setCount((c) => Math.max(0, c - 1));
          else if (before != null && after == null) setCount((c) => c + 1);
        },
      )
      .subscribe((status, err) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          // Non-critical: realtime drops happen on flaky networks; reporter
          // dedupes within 30s and we don't toast for non-critical actions.
          void reportClientError({
            source: "use-unread-notifications",
            message: `Realtime subscribe status=${status}`,
            stack: err instanceof Error ? err.stack : undefined,
            context: { action: "subscribe", topic, userId, status, critical: false },
          });
        }
      });

    channelRef.current = ch;

    return () => {
      const toRemove = channelRef.current;
      channelRef.current = null;
      if (!toRemove) return;
      // Use the captured instance, not a fresh lookup, so we always remove
      // the exact channel this effect created — even if React re-runs the
      // effect concurrently.
      void Promise.resolve(supabase.removeChannel(toRemove)).catch((e) => {
        void reportClientError({
          source: "use-unread-notifications",
          message: "removeChannel failed",
          stack: e instanceof Error ? e.stack : undefined,
          context: { action: "unsubscribe", topic, userId, critical: false },
        });
      });
    };
  }, [userId]);

  return { count, hasUnread: count > 0, loaded, refetch };
}

export default useUnreadNotifications;
