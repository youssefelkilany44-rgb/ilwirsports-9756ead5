import { isSessionChatActive, type SessionLifecycleRow } from "@/lib/session-chat-lifecycle";

export type ChatUnreadRow = {
  kind: "direct" | "session" | "session_dm" | "request";
  key: string;
  unread_count: number;
  lifecycle: SessionLifecycleRow | null;
};
export type ChatUnreadSnapshot = { actor_id: string; rows: ChatUnreadRow[] };

export function parseChatUnreadSnapshot(data: unknown, actorId: string): ChatUnreadSnapshot {
  const value = data as ChatUnreadSnapshot | null;
  if (!value || value.actor_id !== actorId || !Array.isArray(value.rows)) throw new Error("Unread counts are unavailable");
  const keys = new Set<string>();
  for (const row of value.rows) {
    if (!row || !["direct", "session", "session_dm", "request"].includes(row.kind)
      || typeof row.key !== "string" || !row.key || !Number.isSafeInteger(row.unread_count) || row.unread_count < 0
      || (row.kind === "session" && (!row.lifecycle || typeof row.lifecycle !== "object"))) {
      throw new Error("Invalid unread snapshot");
    }
    const key = `${row.kind}:${row.key}`;
    if (keys.has(key)) throw new Error("Duplicate unread thread");
    keys.add(key);
  }
  return value;
}

export function summarizeChatUnreads(snapshot: ChatUnreadSnapshot, now = Date.now()) {
  const counts = new Map<string, number>();
  let total = 0;
  for (const row of snapshot.rows) {
    const count = row.kind === "session" && !isSessionChatActive(row.lifecycle, "joined", now) ? 0 : row.unread_count;
    counts.set(`${row.kind}:${row.key}`, count);
    total += count;
    if (!Number.isSafeInteger(total)) throw new Error("Invalid unread total");
  }
  return { total, counts };
}
