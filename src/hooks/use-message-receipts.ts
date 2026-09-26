import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { getClientUserId } from "@/lib/require-auth-client";
import { readForSessionActor } from "@/lib/session-query-actor";
import { latestReadCursor, readCursorMicros } from "@/lib/chat-read-cursor";
import { useVisibleChatRead } from "@/hooks/use-visible-chat-read";
import { authBoot } from "@/lib/auth-boot";

export function useMessageReceipts(threadId: string | null, peerUserId: string | null) {
  const [receipt, setReceipt] = useState<{ key: string; at: string | null } | null>(null);
  const key = `${threadId}:${peerUserId}`;
  useEffect(() => {
    if (!threadId || !peerUserId) return;
    let cancelled = false;
    const accept = (at: string) => {
      if (!cancelled) setReceipt((prev) => ({ key, at: latestReadCursor(prev?.key === key ? prev.at : null, at) }));
    };
    async function refetch() {
      const { data } = await supabase.from("dm_reads").select("last_read_at")
        .eq("thread_id", threadId!).eq("user_id", peerUserId!).maybeSingle();
      if (data?.last_read_at) accept(data.last_read_at);
    }
    void refetch().catch(() => {});
    const cleanup = createSafeChannel(`dm-reads-${threadId}`, (ch) =>
      ch.on("postgres_changes", { event: "*", schema: "public", table: "dm_reads", filter: `thread_id=eq.${threadId}` },
        (payload: any) => {
          const row = payload.new as { user_id?: string; last_read_at?: string };
          if (row?.user_id === peerUserId && row.last_read_at) accept(row.last_read_at);
        }), (status) => {
          if (status === "SUBSCRIBED") {
            void refetch().catch(() => {});
            void flushDmReadQueue();
          }
        });
    return () => { cancelled = true; cleanup(); };
  }, [threadId, peerUserId, key]);
  return receipt?.key === key ? receipt.at : null;
}

// v1 contained wall-clock cursors. Leave it intact, but never replay it as a visible read.
// Separate immutable entries avoid cross-tab read/modify/write queue loss.
export const DM_READ_QUEUE_PREFIX = "ilwir:dm-visible-read:v2:";
type QueuedRead = { thread_id: string; user_id: string; last_read_at: string };
const queueKey = (row: QueuedRead) => DM_READ_QUEUE_PREFIX + [row.user_id, row.thread_id, row.last_read_at].map(encodeURIComponent).join(":");
function queuedReads(): Array<{ key: string; row: QueuedRead }> {
  const rows: Array<{ key: string; row: QueuedRead }> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(DM_READ_QUEUE_PREFIX)) continue;
      try {
        const row = JSON.parse(localStorage.getItem(key) ?? "null") as QueuedRead;
        if (row && typeof row.user_id === "string" && typeof row.thread_id === "string" &&
            typeof row.last_read_at === "string" && readCursorMicros(row.last_read_at) !== null && key === queueKey(row)) rows.push({ key, row });
      } catch { /* Invalid entries are not acknowledgements. */ }
    }
  } catch { /* Storage may be unavailable. In-memory observer retries remain available. */ }
  return rows;
}
function removeAcknowledged(row: QueuedRead) {
  for (const item of queuedReads()) {
    if (item.row.user_id === row.user_id && item.row.thread_id === row.thread_id &&
        latestReadCursor(row.last_read_at, item.row.last_read_at) === row.last_read_at) {
      try { localStorage.removeItem(item.key); } catch { /* Safe to replay an idempotent cursor. */ }
    }
  }
}
function queueRead(row: QueuedRead) {
  localStorage.setItem(queueKey(row), JSON.stringify(row));
  const sameThread = queuedReads().filter((item) => item.row.user_id === row.user_id && item.row.thread_id === row.thread_id);
  const maximum = sameThread.reduce((at, item) => latestReadCursor(at, item.row.last_read_at)!, row.last_read_at);
  for (const item of sameThread) {
    if (readCursorMicros(item.row.last_read_at)! < readCursorMicros(maximum)!) localStorage.removeItem(item.key);
  }
}
async function persistRead(row: QueuedRead) {
  await readForSessionActor(row.user_id, async () => {
    const { error } = await supabase.from("dm_reads").upsert(row, { onConflict: "thread_id,user_id" });
    if (error) throw new Error("Read acknowledgement unavailable");
  });
}

/** Explicit persisted-message timestamp only. No default wall-clock acknowledgement. */
export async function markMessageAsSeen(threadId: string, userId: string, at: string): Promise<void> {
  if (getClientUserId() !== userId || readCursorMicros(at) === null) throw new Error("Invalid read cursor");
  const row: QueuedRead = { thread_id: threadId, user_id: userId, last_read_at: at };
  try {
    if (!navigator.onLine) throw new Error("Offline");
    await persistRead(row);
    removeAcknowledged(row);
  } catch (error) {
    if (getClientUserId() === userId) {
      try { queueRead(row); } catch { /* Observer retains the pending cursor. */ }
    }
    throw error;
  }
}

const flushes = new Map<string, { promise: Promise<void>; current: () => boolean }>();
export function flushDmReadQueue(): Promise<void> {
  const actor = getClientUserId();
  if (!actor || !navigator.onLine) return Promise.resolve();
  const existing = flushes.get(actor);
  if (existing?.current()) return existing.promise;
  let departed = false;
  const unsubscribe = authBoot.subscribe(() => { if (getClientUserId() !== actor) departed = true; });
  const entry = { promise: Promise.resolve(), current: () => !departed };
  const flushing = (async () => {
    await readForSessionActor(actor, async () => {
      const rows = new Map<string, QueuedRead>();
      for (const { row } of queuedReads()) {
        if (row.user_id !== actor) continue;
        const previous = rows.get(row.thread_id);
        if (!previous || latestReadCursor(previous.last_read_at, row.last_read_at) === row.last_read_at) rows.set(row.thread_id, row);
      }
      for (const row of rows.values()) {
        if (departed || getClientUserId() !== actor) return;
        try { await persistRead(row); removeAcknowledged(row); }
        catch { break; }
      }
    });
  })().catch(() => {}).finally(() => {
    unsubscribe();
    if (flushes.get(actor) === entry) flushes.delete(actor);
  });
  entry.promise = flushing;
  flushes.set(actor, entry);
  return flushing;
}

export function useDmReadsQueueFlusher() {
  const actor = useUserId();
  useEffect(() => {
    if (!actor) return;
    void flushDmReadQueue();
    const resume = () => { if (!document.hidden) void flushDmReadQueue(); };
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    return () => { window.removeEventListener("online", resume); window.removeEventListener("focus", resume); };
  }, [actor]);
}

export function useSeenObserver(threadId: string | null, userId: string | null, peerId: string | null) {
  return useVisibleChatRead(threadId && peerId ? `direct:${threadId}:${peerId}` : null, userId,
    async (at) => { if (threadId && userId) await markMessageAsSeen(threadId, userId, at); });
}
