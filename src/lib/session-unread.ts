// Session chat unread tracker.
// Uses the existing session_chat_reads.last_read_at row maintained by the
// chat route (sessions.$sessionId.chat.tsx) and counts session_chat_messages
// newer than that timestamp authored by other users.
//
// Opening the chat route writes last_read_at = now(), which naturally resets
// the badge.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { currentUserId } from "@/lib/current-user";

export function useSessionsUnread(sessionIds: string[]): Record<string, number> {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const key = sessionIds.slice().sort().join(",");

  useEffect(() => {
    if (!sessionIds.length) {
      setCounts({});
      return;
    }
    let cancelled = false;
    let meId: string | null = null;

    const compute = async () => {
      meId = await currentUserId();
      if (!meId) return;
      const { data: reads } = await supabase
        .from("session_chat_reads")
        .select("session_id,last_read_at")
        .in("session_id", sessionIds)
        .eq("user_id", meId);
      const readMap = new Map<string, string>(
        (reads ?? []).map((r: any) => [r.session_id, r.last_read_at]),
      );
      const next: Record<string, number> = {};
      await Promise.all(
        sessionIds.map(async (sid) => {
          const readCutoff = readMap.get(sid) ?? "1970-01-01T00:00:00Z";
          const { data: mine } = await supabase
            .from("session_chat_messages")
            .select("created_at")
            .eq("session_id", sid)
            .eq("user_id", meId!)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          const since =
            mine?.created_at && mine.created_at > readCutoff ? mine.created_at : readCutoff;
          const { count } = await supabase
            .from("session_chat_messages")
            .select("id", { count: "exact", head: true })
            .eq("session_id", sid)
            .gt("created_at", since)
            .neq("user_id", meId!)
            .neq("kind", "system")
            .is("deleted_at", null);
          next[sid] = count ?? 0;
        }),
      );
      if (!cancelled) setCounts(next);
    };

    void compute();

    // Realtime: bump when a new message arrives for any tracked session.
    const ch = supabase
      .channel(`sessions-unread-${key.slice(0, 32)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "session_chat_messages" },
        (payload: any) => {
          const sid = payload?.new?.session_id;
          const uid = payload?.new?.user_id;
          const kind = payload?.new?.kind;
          if (!sid || !sessionIds.includes(sid)) return;
          if (uid && uid === meId) return;
          if (kind === "system") return;
          setCounts((p) => ({ ...p, [sid]: (p[sid] ?? 0) + 1 }));
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "session_chat_reads" },
        (payload: any) => {
          const sid = payload?.new?.session_id;
          const uid = payload?.new?.user_id;
          if (!sid || !sessionIds.includes(sid)) return;
          if (uid !== meId) return;
          setCounts((p) => ({ ...p, [sid]: 0 }));
        },
      );
    safeSubscribe(ch);

    return () => {
      cancelled = true;
      safeRemoveChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return counts;
}
