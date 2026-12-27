import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { readForSessionActor as readForActor } from "@/lib/session-query-actor";
import { parseChatUnreadSnapshot, summarizeChatUnreads } from "@/lib/chats-unread-snapshot";
import { sessionEndMs, SESSION_CHAT_GRACE_MS } from "@/lib/session-chat-lifecycle";
import { peopleSuggestionsQueryKey } from "@/lib/people-suggestions-cache";

export const chatsUnreadKey = (uid: string | null | undefined) => ["chats-unread", uid] as const;
// Message-table events are unfiltered (RLS scopes delivery), so every visible
// message can trigger a snapshot RPC; a 5s trailing window coalesces bursts.
export const CHATS_UNREAD_DEBOUNCE_MS = 5_000;
const DEBOUNCE_MS = CHATS_UNREAD_DEBOUNCE_MS;
// Only tables that carry unread messages. sessions/clubs/club_chat_channels/
// dm_threads were dropped: public or thread-metadata rows fanned every user's
// edit out to every client without changing anyone's unread count.
export const CHATS_UNREAD_MESSAGE_TABLES = ["dm_messages", "session_chat_messages", "session_dm_messages", "club_chat_messages"] as const;
type Subscription = { references: number; dispose: () => void };
const subscriptions = new WeakMap<QueryClient, Map<string, Subscription>>();

/** Nav and inbox share one subscription, one query and the existing read markers. */
function acquireUnreadSubscription(qc: QueryClient, uid: string) {
  const actors = subscriptions.get(qc) ?? new Map<string, Subscription>();
  subscriptions.set(qc, actors);
  let entry = actors.get(uid);
  if (!entry) {
    let disposed = false;
    let running = false;
    let dirty = false;
    let overviewDirty = false;
    let socialDirty = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      timer = undefined;
      if (disposed || running || document.hidden) return;
      running = true;
      dirty = false;
      const refreshOverview = overviewDirty;
      overviewDirty = false;
      const refreshSocial = socialDirty;
      socialDirty = false;
      try {
        // Events during a fetch leave dirty=true; reconcile once afterwards.
        await Promise.all([
          qc.invalidateQueries({ queryKey: chatsUnreadKey(uid), exact: true }, { cancelRefetch: false }),
          ...(refreshOverview ? [
            qc.invalidateQueries({ queryKey: ["chats-overview", uid] }, { cancelRefetch: false }),
            qc.invalidateQueries({ queryKey: ["friend-requests-incoming", uid] }, { cancelRefetch: false }),
          ] : []),
          // Only a social event refetches expensive personalized suggestions,
          // never an unrelated DM or session chat message.
          ...(refreshSocial ? [
            qc.invalidateQueries({ queryKey: peopleSuggestionsQueryKey(uid) }, { cancelRefetch: false }),
          ] : []),
        ]);
      } finally {
        running = false;
        if (dirty) scheduleRefresh();
      }
    };
    const scheduleRefresh = (overview = false, social = false) => {
      dirty = true;
      overviewDirty ||= overview;
      socialDirty ||= social;
      if (disposed || running || timer || document.hidden) return;
      timer = setTimeout(() => { void refresh().catch(() => {}); }, DEBOUNCE_MS);
    };
    const onVisible = () => { if (!document.hidden) scheduleRefresh(true); };
    const stop = createSafeChannel(`chat-unread:${uid}`, (ch) => {
      for (const table of CHATS_UNREAD_MESSAGE_TABLES) {
        ch.on("postgres_changes", { event: "*", schema: "public", table }, () => scheduleRefresh(true));
      }
      for (const [table, column] of [["dm_reads", "user_id"], ["session_chat_reads", "user_id"], ["session_dm_reads", "reader_user_id"]]) {
        ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `${column}=eq.${uid}` }, () => scheduleRefresh());
      }
      // Friendships isn't in the Realtime publication. A published, RLS-owned
      // notification row is emitted by requestFriend on a NEW pending request;
      // use it as the recipient's safe invalidation signal instead of a dead
      // friendships listener. Never process notification bodies here.
      ch.on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications",
        filter: `user_id=eq.${uid}`,
      }, (payload) => {
        const kind = (payload.new as { type?: unknown } | undefined)?.type;
        if (kind === "friend_request") scheduleRefresh(true, true);
      });
      ch.on("postgres_changes", { event: "*", schema: "public", table: "session_participants", filter: `user_id=eq.${uid}` }, () => scheduleRefresh(true));
      ch.on("postgres_changes", { event: "*", schema: "public", table: "club_members", filter: `user_id=eq.${uid}` }, () => scheduleRefresh(true));
    }, (status) => { if (status === "SUBSCRIBED") scheduleRefresh(true); });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    entry = { references: 0, dispose: () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    } };
    actors.set(uid, entry);
  }
  entry.references++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--entry!.references === 0) {
      entry!.dispose();
      actors.delete(uid);
      if (!actors.size) subscriptions.delete(qc);
    }
  };
}

export function useChatsUnreadSnapshot() {
  const uid = useUserId();
  const qc = useQueryClient();
  const [now, setNow] = useState(Date.now);
  const query = useQuery({
    queryKey: chatsUnreadKey(uid),
    enabled: !!uid,
    queryFn: () => readForActor(uid ?? null, async () => {
      if (!uid) throw new Error("Authentication required");
      // A sign-out clears the token before React drops the uid; a refetch in
      // that gap must not send an anonymous RPC (it answered 401 in logs).
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session) return { actor_id: uid, rows: [] };
      } catch {
        return { actor_id: uid, rows: [] };
      }
      const { data, error } = await (supabase as any).rpc("get_my_chat_unreads");
      if (error) throw new Error("Unread counts are unavailable");
      return parseChatUnreadSnapshot(data, uid);
    }),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
    // A badge count is decorative chrome: a transient get_my_chat_unreads
    // failure must never escalate through the global throwOnError default
    // (non-auth errors throw) and take the whole route down with the
    // BottomNav. Observed live: first load of /orders painted the route
    // error page ("Unread counts are unavailable") and recovered on retry.
    throwOnError: false,
  });
  const snapshot = uid && query.data?.actor_id === uid ? query.data : undefined;
  useEffect(() => {
    if (!uid) return;
    return acquireUnreadSubscription(qc, uid);
  }, [qc, uid]);
  useEffect(() => { setNow(Date.now()); }, [snapshot]);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const boundaries = (snapshot?.rows ?? []).flatMap((row) => {
      const end = row.kind === "session" ? sessionEndMs(row.lifecycle) : null;
      return end && end + SESSION_CHAT_GRACE_MS >= now ? [end + SESSION_CHAT_GRACE_MS + 1] : [];
    });
    const delay = boundaries.length ? Math.min(...boundaries) - Date.now() : null;
    const timer = delay !== null ? setTimeout(update, Math.min(Math.max(delay, 1), 2_147_483_647)) : undefined;
    window.addEventListener("focus", update);
    return () => { if (timer) clearTimeout(timer); window.removeEventListener("focus", update); };
  }, [snapshot, now]);
  const summary = useMemo(() => snapshot ? summarizeChatUnreads(snapshot, now) : undefined, [snapshot, now]);
  return { ...query, snapshot, summary };
}

export function useChatsUnreadTotal(): number {
  return useChatsUnreadSnapshot().summary?.total ?? 0;
}
