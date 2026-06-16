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

  useEffect(() => {
    if (!userId) return;
    return createSafeChannel(
      `unread-notifs:${userId}`,
      (ch) =>
        ch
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
          ),
      (status, err) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          void reportClientError({
            source: "use-unread-notifications",
            message: `Realtime subscribe status=${status}`,
            stack: err instanceof Error ? err.stack : undefined,
            context: { action: "subscribe", userId, status, critical: false },
          });
        }
      },
    );
  }, [userId]);

  return { count, hasUnread: count > 0, loaded, refetch };
}

export default useUnreadNotifications;
