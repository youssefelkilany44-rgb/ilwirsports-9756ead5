/**
 * Live unread notification count for the current user — the ONE canonical
 * unread derivation.
 *
 * Combines two sources:
 *  - `notification_history` (push notifications) — unread when `opened_at IS NULL`
 *  - `notifications` (in-app: verification, support, achievements) — unread when `read_at IS NULL`
 *
 * DB-load contract: the two HEAD counts live in ONE shared react-query entry
 * (`["unread-notifications", uid]`), so every consumer (TopBar bell, profile)
 * reads the same cache — N mounts cost one count pair, not N. There is no
 * polling and no focus/pathname refetch. The only refetch trigger is the
 * shared user realtime hub (already filtered to this user): ONE bridge per
 * (query client, user) invalidates the key — trailing-debounced so a burst
 * (e.g. "mark all read") costs one recount — no matter how many consumers
 * are mounted. Reconnects are owned by useRealtimeNotifications in __root.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { acquireUserRealtimeHub, type RealtimeStatus } from "@/integrations/supabase/user-realtime-hub";
import { useUserId } from "@/hooks/use-user-id";

export const UNREAD_NOTIFICATIONS_STALE_MS = 60_000;
/** Coalesces realtime bursts into a single recount. */
export const UNREAD_INVALIDATE_DEBOUNCE_MS = 750;
/** A SUBSCRIBED status this soon after a count is the initial join, not a reconnect gap. */
const RESUBSCRIBE_FRESH_MS = 5_000;

export const unreadNotificationsKey = (userId: string | null | undefined) =>
  ["unread-notifications", userId ?? null] as const;

type UnreadCounts = { historyCount: number; notifCount: number };

async function fetchUnreadCounts(userId: string): Promise<UnreadCounts> {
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
  return { historyCount: hc ?? 0, notifCount: nc ?? 0 };
}

/**
 * One realtime → query-cache bridge per (QueryClient, user). Ref-counted so
 * the hub listeners are registered once regardless of consumer count.
 */
type Bridge = { refs: number; dispose: () => void };
const bridges = new WeakMap<QueryClient, Map<string, Bridge>>();

function acquireUnreadBridge(qc: QueryClient, userId: string): () => void {
  let perClient = bridges.get(qc);
  if (!perClient) {
    perClient = new Map();
    bridges.set(qc, perClient);
  }
  let bridge = perClient.get(userId);
  if (!bridge) {
    const key = unreadNotificationsKey(userId);
    const { hub, release } = acquireUserRealtimeHub(userId);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void qc.invalidateQueries({ queryKey: key });
      }, UNREAD_INVALIDATE_DEBOUNCE_MS);
    };
    const onStatus = (status: RealtimeStatus) => {
      if (status !== "SUBSCRIBED") return;
      const state = qc.getQueryState(key);
      if (state?.fetchStatus === "fetching") return;
      if (state?.dataUpdatedAt && Date.now() - state.dataUpdatedAt < RESUBSCRIBE_FRESH_MS) return;
      schedule();
    };
    hub.onHistoryInsert.add(schedule);
    hub.onHistoryUpdate.add(schedule);
    hub.onHistoryDelete.add(schedule);
    hub.onNotificationsInsert.add(schedule);
    hub.onNotificationsUpdate.add(schedule);
    hub.onNotificationsDelete.add(schedule);
    hub.onStatus.add(onStatus);
    const created: Bridge = {
      refs: 0,
      dispose: () => {
        if (timer) clearTimeout(timer);
        hub.onHistoryInsert.delete(schedule);
        hub.onHistoryUpdate.delete(schedule);
        hub.onHistoryDelete.delete(schedule);
        hub.onNotificationsInsert.delete(schedule);
        hub.onNotificationsUpdate.delete(schedule);
        hub.onNotificationsDelete.delete(schedule);
        hub.onStatus.delete(onStatus);
        release();
      },
    };
    perClient.set(userId, created);
    bridge = created;
  }
  const owned = bridge;
  const map = perClient;
  owned.refs += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    owned.refs -= 1;
    if (owned.refs > 0) return;
    owned.dispose();
    if (map.get(userId) === owned) map.delete(userId);
  };
}

export function useUnreadNotifications() {
  const userId = useUserId();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: unreadNotificationsKey(userId),
    queryFn: () => fetchUnreadCounts(userId as string),
    enabled: !!userId,
    staleTime: UNREAD_NOTIFICATIONS_STALE_MS,
    refetchOnWindowFocus: false,
    refetchInterval: false,
  });

  useEffect(() => {
    if (!userId) return;
    return acquireUnreadBridge(qc, userId);
  }, [qc, userId]);

  const count = userId ? (query.data?.historyCount ?? 0) + (query.data?.notifCount ?? 0) : 0;
  const loaded = !userId || query.data !== undefined || query.isError;
  return { count, hasUnread: count > 0, loaded, refetch: query.refetch };
}
