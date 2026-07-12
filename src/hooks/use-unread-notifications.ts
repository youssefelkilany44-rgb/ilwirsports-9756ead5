/**
 * Live unread notification count for the current user.
 *
 * Combines two sources:
 *  - `notification_history` (push notifications) — unread when `opened_at IS NULL`
 *  - `notifications` (in-app: verification, support, achievements) — unread when `read_at IS NULL`
 *
 * Seeded with HEAD counts on mount, then incremented/decremented in realtime
 * from both tables. Best-effort: if realtime is disabled for one table, the
 * other still works.
 */
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { reportClientError } from "@/lib/error-reporter";

export function useUnreadNotifications() {
  const userId = useUserId();
  const [historyCount, setHistoryCount] = useState(0);
  const [notifCount, setNotifCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const refetch = useCallback(async () => {
    if (!userId) {
      setHistoryCount(0);
      setNotifCount(0);
      setLoaded(true);
      return;
    }
    const [{ count: hc }, { count: nc }] = await Promise.all([
      supabase
        .from("notification_history")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("opened_at", null),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null),
    ]);
    setHistoryCount(hc ?? 0);
    setNotifCount(nc ?? 0);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setHistoryCount(0);
      setNotifCount(0);
      setLoaded(true);
      return;
    }
    (async () => {
      const [{ count: hc }, { count: nc }] = await Promise.all([
        supabase
          .from("notification_history")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("opened_at", null),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("read_at", null),
      ]);
      if (!cancelled) {
        setHistoryCount(hc ?? 0);
        setNotifCount(nc ?? 0);
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const cleanupHistory = createSafeChannel(
      `unread-notifs:${userId}`,
      (ch) =>
        ch
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "notification_history",
              filter: `user_id=eq.${userId}`,
            },
            (payload: any) => {
              if (payload?.new?.opened_at == null) setHistoryCount((c) => c + 1);
            },
          )
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "notification_history",
              filter: `user_id=eq.${userId}`,
            },
            (payload: any) => {
              const before = payload?.old?.opened_at;
              const after = payload?.new?.opened_at;
              if (before == null && after != null) setHistoryCount((c) => Math.max(0, c - 1));
              else if (before != null && after == null) setHistoryCount((c) => c + 1);
            },
          ),
      (status, err) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          void reportClientError({
            source: "use-unread-notifications",
            message: `Realtime subscribe status=${status} (notification_history)`,
            stack: err instanceof Error ? err.stack : undefined,
            context: {
              action: "subscribe",
              userId,
              status,
              table: "notification_history",
              critical: false,
            },
          });
        }
      },
    );

    const cleanupNotifs = createSafeChannel(
      `unread-notifs-inapp:${userId}`,
      (ch) =>
        ch
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "notifications",
              filter: `user_id=eq.${userId}`,
            },
            (payload: any) => {
              if (payload?.new?.read_at == null) setNotifCount((c) => c + 1);
            },
          )
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "notifications",
              filter: `user_id=eq.${userId}`,
            },
            (payload: any) => {
              const before = payload?.old?.read_at;
              const after = payload?.new?.read_at;
              if (before == null && after != null) setNotifCount((c) => Math.max(0, c - 1));
              else if (before != null && after == null) setNotifCount((c) => c + 1);
            },
          )
          .on(
            "postgres_changes",
            {
              event: "DELETE",
              schema: "public",
              table: "notifications",
              filter: `user_id=eq.${userId}`,
            },
            (payload: any) => {
              if (payload?.old?.read_at == null) setNotifCount((c) => Math.max(0, c - 1));
            },
          ),
      (status, err) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          void reportClientError({
            source: "use-unread-notifications",
            message: `Realtime subscribe status=${status} (notifications)`,
            stack: err instanceof Error ? err.stack : undefined,
            context: {
              action: "subscribe",
              userId,
              status,
              table: "notifications",
              critical: false,
            },
          });
        }
      },
    );

    return () => {
      cleanupHistory?.();
      cleanupNotifs?.();
    };
  }, [userId]);

  const count = historyCount + notifCount;
  return { count, hasUnread: count > 0, loaded, refetch };
}

export default useUnreadNotifications;
