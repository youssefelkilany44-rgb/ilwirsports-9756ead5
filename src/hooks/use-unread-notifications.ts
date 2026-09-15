/**
 * Live unread notification count for the current user — the ONE canonical
 * unread derivation.
 *
 * Combines two sources:
 *  - `notification_history` (push notifications) — unread when `opened_at IS NULL`
 *  - `notifications` (in-app: verification, support, achievements) — unread when `read_at IS NULL`
 *
 * Seeded with HEAD counts on mount, then incremented/decremented in realtime
 * via the shared user realtime hub (ONE channel per user — see
 * user-realtime-hub.ts). Reconnects are owned by useRealtimeNotifications in
 * __root; this hook only listens, so N mounts cost zero extra channels.
 */
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { acquireUserRealtimeHub } from "@/integrations/supabase/user-realtime-hub";
import { useUserId } from "@/hooks/use-user-id";

export function useUnreadNotifications() {
  const userId = useUserId();
  const [historyCount, setHistoryCount] = useState(0);
  const [notifCount, setNotifCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const headCounts = useCallback(async () => {
    if (!userId) {
      setHistoryCount(0);
      setNotifCount(0);
      setLoaded(true);
      return { hc: 0, nc: 0 };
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
    return { hc: hc ?? 0, nc: nc ?? 0 };
  }, [userId]);

  const refetch = headCounts;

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
    const { hub, release } = acquireUserRealtimeHub(userId);

    const onHistoryInsert = (payload: { new: Record<string, unknown> }) => {
      if (payload?.new?.opened_at == null) setHistoryCount((c) => c + 1);
    };
    const onHistoryUpdate = (payload: { old: Record<string, unknown>; new: Record<string, unknown> }) => {
      const before = payload?.old?.opened_at;
      const after = payload?.new?.opened_at;
      if (before == null && after != null) setHistoryCount((c) => Math.max(0, c - 1));
      else if (before != null && after == null) setHistoryCount((c) => c + 1);
    };
    const onNotifInsert = (payload: { new: Record<string, unknown> }) => {
      if (payload?.new?.read_at == null) setNotifCount((c) => c + 1);
    };
    const onNotifUpdate = (payload: { old: Record<string, unknown>; new: Record<string, unknown> }) => {
      const before = payload?.old?.read_at;
      const after = payload?.new?.read_at;
      if (before == null && after != null) setNotifCount((c) => Math.max(0, c - 1));
      else if (before != null && after == null) setNotifCount((c) => c + 1);
    };
    // Deletes carry only the primary key in `old`; whether the deleted row
    // was unread is unknowable from the payload, so recount from the source.
    const onHistoryDelete = () => { void headCounts(); };
    const onNotifDelete = () => { void headCounts(); };
    const onStatus = (status: string) => {
      if (status === "SUBSCRIBED") void headCounts();
    };

    hub.onHistoryInsert.add(onHistoryInsert);
    hub.onHistoryUpdate.add(onHistoryUpdate);
    hub.onHistoryDelete.add(onHistoryDelete);
    hub.onNotificationsInsert.add(onNotifInsert);
    hub.onNotificationsUpdate.add(onNotifUpdate);
    hub.onNotificationsDelete.add(onNotifDelete);
    hub.onStatus.add(onStatus);

    return () => {
      hub.onHistoryInsert.delete(onHistoryInsert);
      hub.onHistoryUpdate.delete(onHistoryUpdate);
      hub.onHistoryDelete.delete(onHistoryDelete);
      hub.onNotificationsInsert.delete(onNotifInsert);
      hub.onNotificationsUpdate.delete(onNotifUpdate);
      hub.onNotificationsDelete.delete(onNotifDelete);
      hub.onStatus.delete(onStatus);
      release();
    };
  }, [userId, headCounts]);

  const count = historyCount + notifCount;
  return { count, hasUnread: count > 0, loaded, refetch };
}
