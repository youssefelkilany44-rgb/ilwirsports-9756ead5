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
  // Must mirror the per-row logic in _tabs.chats.tsx: exclude ended/cancelled/
  // locked/blocked sessions, otherwise old sessions with no read marker count
  // every message since EPOCH and inflate the tab badge.
  const INACTIVE = ["cancelled", "completed"];
  const [hosted, joined] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, status")
      .eq("host_id", uid)
      .limit(100),
    supabase
      .from("session_participants")
      .select("session_id, sessions!inner(id, status)")
      .eq("user_id", uid)
      .eq("status", "joined")
      .limit(200),
  ]);
  const isActive = (lc: string | null | undefined) =>
    !INACTIVE.includes((lc ?? "scheduled") as string);
  const sessionIds = Array.from(
    new Set<string>([
      ...((hosted.data ?? [])
        .filter((r: any) => isActive(r.status))
        .map((r: any) => r.id) as string[]),
      ...((joined.data ?? [])
        .filter((r: any) => isActive(r.sessions?.status))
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
            "postgres_changes",
            { event: "*", schema: "public", table: "session_chat_reads", filter: `user_id=eq.${uid}` },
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
