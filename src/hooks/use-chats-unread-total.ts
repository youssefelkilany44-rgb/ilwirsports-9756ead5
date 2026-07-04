/**
 * Aggregated unread count across DM threads + session chats for the
 * signed-in user. Powers the red dot on the Chats tab in the bottom nav.
 *
 * Reuses the existing dm_reads / session_chat_reads markers — does NOT
 * build a parallel system. Stays live by subscribing to:
 *  - dm_messages INSERT  (postgres_changes; table is in supabase_realtime)
 *  - dm_reads UPDATE/INSERT filtered to me
 *  - session_chat_messages INSERT (now in supabase_realtime)
 *  - session_chat_reads UPDATE/INSERT filtered to me
 *
 * Falls silent (returns 0) when signed-out / SSR.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";

const EPOCH = "1970-01-01T00:00:00Z";

async function computeTotal(uid: string): Promise<number> {
  let total = 0;

  // --- DMs ---
  const { data: threads } = await supabase
    .from("dm_threads")
    .select("id")
    .or(`user_a.eq.${uid},user_b.eq.${uid}`)
    .limit(200);
  const threadIds = (threads ?? []).map((t: { id: string }) => t.id);
  if (threadIds.length) {
    const { data: reads } = await supabase
      .from("dm_reads")
      .select("thread_id,last_read_at")
      .eq("user_id", uid)
      .in("thread_id", threadIds);
    const readBy = new Map<string, string>(
      (reads ?? []).map((r: any) => [r.thread_id, r.last_read_at]),
    );
    const counts = await Promise.all(
      threadIds.map(async (tid) => {
        const readCutoff = readBy.get(tid) ?? EPOCH;
        const { data: mine } = await supabase
          .from("dm_messages")
          .select("created_at")
          .eq("thread_id", tid)
          .eq("sender_id", uid)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const cutoff = mine?.created_at && mine.created_at > readCutoff ? mine.created_at : readCutoff;
        const { count } = await supabase
          .from("dm_messages")
          .select("id", { count: "exact", head: true })
          .eq("thread_id", tid)
          .neq("sender_id", uid)
          .gt("created_at", cutoff)
          .is("deleted_at", null);
        return count ?? 0;
      }),
    );
    for (const n of counts) total += n;
  }

  // --- Session chats (active sessions I'm in or hosting) ---
  // MUST mirror per-row classifyLifecycle in _tabs.chats.tsx, otherwise old
  // locked / time-ended sessions (status='scheduled' but chat_status='locked'
  // or end_at past) inflate the tab badge with messages the UI hides.
  const INACTIVE_STATUS = ["cancelled", "completed"];
  const INACTIVE_CHAT = ["locked", "ended", "cancelled"];
  const GRACE_MS = 30 * 60 * 1000;
  const isActive = (row: { status?: any; chat_status?: any; end_at?: any; start_at?: any } | null | undefined) => {
    if (!row) return false;
    if (INACTIVE_STATUS.includes((row.status ?? "") as string)) return false;
    if (INACTIVE_CHAT.includes((row.chat_status ?? "") as string)) return false;
    const endMs = row.end_at
      ? new Date(row.end_at).getTime()
      : row.start_at
        ? new Date(row.start_at).getTime() + 2 * 60 * 60 * 1000
        : null;
    if (endMs && endMs + GRACE_MS < Date.now()) return false;
    return true;
  };
  const [hosted, joined] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, status, chat_status, end_at, start_at")
      .eq("host_id", uid)
      .limit(200),
    supabase
      .from("session_participants")
      .select("session_id, status, sessions!inner(id, status, chat_status, end_at, start_at)")
      .eq("user_id", uid)
      .in("status", ["joined", "attended"])
      .limit(200),
  ]);
  const sessionIds = Array.from(
    new Set<string>([
      ...((hosted.data ?? [])
        .filter((r: any) => isActive(r))
        .map((r: any) => r.id) as string[]),
      ...((joined.data ?? [])
        .filter((r: any) => isActive(r.sessions))
        .map((r: any) => r.session_id) as string[]),
    ]),
  );

  if (sessionIds.length) {
    const { data: reads } = await supabase
      .from("session_chat_reads")
      .select("session_id,last_read_at")
      .eq("user_id", uid)
      .in("session_id", sessionIds);
    const readBy = new Map<string, string>(
      (reads ?? []).map((r: any) => [r.session_id, r.last_read_at]),
    );
    const counts = await Promise.all(
      sessionIds.map(async (sid) => {
        const readCutoff = readBy.get(sid) ?? EPOCH;
        const { data: mine } = await supabase
          .from("session_chat_messages")
          .select("created_at")
          .eq("session_id", sid)
          .eq("user_id", uid)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const cutoff = mine?.created_at && mine.created_at > readCutoff ? mine.created_at : readCutoff;
        const { count } = await supabase
          .from("session_chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("session_id", sid)
          .neq("user_id", uid)
          .neq("kind", "system")
          .gt("created_at", cutoff)
          .is("deleted_at", null);
        return count ?? 0;
      }),
    );
    for (const n of counts) total += n;
  }

  // --- Incoming friend requests (pending) ---
  const { count: friendReqCount } = await supabase
    .from("friendships")
    .select("id", { count: "exact", head: true })
    .eq("addressee_id", uid)
    .eq("status", "pending");
  total += friendReqCount ?? 0;

  return total;
}

export function useChatsUnreadTotal(): number {
  const uid = useUserId();
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!uid) {
      setTotal(0);
      return;
    }
    let cancelled = false;
    const refresh = async () => {
      try {
        const n = await computeTotal(uid);
        if (!cancelled) setTotal(n);
      } catch {
        /* fail silently */
      }
    };
    void refresh();

    const cleanup = createSafeChannel(
      `chat-unread:${uid}`,
      (ch) =>
        ch
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "dm_messages" },
            (p: any) => {
              if (p?.new?.sender_id && p.new.sender_id !== uid) void refresh();
            },
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "dm_reads", filter: `user_id=eq.${uid}` },
            () => void refresh(),
          )
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "session_chat_messages" },
            (p: any) => {
              if (p?.new?.user_id && p.new.user_id !== uid) void refresh();
            },
          )
          .on(
            // Host soft-deletes a message (UPDATE sets deleted_at) — recompute
            // so the badge ticks down live without a cold refetch.
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "session_chat_messages" },
            () => void refresh(),
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "session_chat_reads", filter: `user_id=eq.${uid}` },
            () => void refresh(),
          )
          .on(
            // Lock / unlock / end / cancel changes which sessions count toward
            // the badge under classifyLifecycle — refresh on any sessions row
            // update so the badge stays accurate without a refresh.
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "sessions" },
            () => void refresh(),
          )
          .on(
            // Incoming friend request created / accepted / declined — keep
            // the chats badge live without a refresh.
            "postgres_changes",
            { event: "*", schema: "public", table: "friendships", filter: `addressee_id=eq.${uid}` },
            () => void refresh(),
          ),
    );

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [uid]);

  return total;
}
