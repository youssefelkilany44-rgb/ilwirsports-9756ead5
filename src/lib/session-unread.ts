// Session chat unread badges for the sessions list.
// Reads the shared get_my_chat_unreads snapshot (same query + ref-counted
// channel as the nav/inbox badge) instead of issuing 1+2N queries and opening
// unfiltered realtime channels per list. The RPC's `session` rows use the
// same rule the old per-session queries did: messages by other users, not
// system, not deleted, newer than max(session_chat_reads.last_read_at, my
// last message). Raw counts are used so the card badge is unchanged.
//
// Opening the chat route writes last_read_at = now(); the shared hook's
// filtered session_chat_reads listener then refreshes the snapshot.
import { useMemo } from "react";
import { useChatsUnreadSnapshot } from "@/hooks/use-chats-unread-total";

export function useSessionsUnread(sessionIds: string[]): Record<string, number> {
  const { snapshot } = useChatsUnreadSnapshot();
  const key = sessionIds.slice().sort().join(",");
  return useMemo(() => {
    if (!key) return {};
    const wanted = new Set(key.split(","));
    const counts: Record<string, number> = {};
    for (const row of snapshot?.rows ?? []) {
      if (row.kind === "session" && wanted.has(row.key)) counts[row.key] = row.unread_count;
    }
    return counts;
  }, [snapshot, key]);
}
