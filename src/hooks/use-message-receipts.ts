import { useEffect, useRef, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Realtime peer read-receipt subscription for a DM thread.
 *
 * Subscribes to `public.dm_reads` UPDATEs filtered by thread_id, and exposes
 * the peer's `last_read_at`. Also re-fetches on (re)SUBSCRIBE so reconnects
 * produce a correct value without a page refresh.
 */
export function useMessageReceipts(threadId: string | null, peerUserId: string | null) {
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  const instanceIdRef = useRef<string>(Math.random().toString(36).slice(2));

  useEffect(() => {
    if (!threadId || !peerUserId) return;
    let cancelled = false;

    async function refetch() {
      const { data } = await supabase
        .from("dm_reads")
        .select("last_read_at")
        .eq("thread_id", threadId!)
        .eq("user_id", peerUserId!)
        .maybeSingle();
      if (!cancelled && data?.last_read_at) setPeerReadAt(data.last_read_at as string);
    }
    void refetch();

    const ch = supabase
      .channel(`dm-reads-${threadId}-${instanceIdRef.current}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dm_reads", filter: `thread_id=eq.${threadId}` },
        (payload) => {
          const row = (payload.new ?? payload.old) as { user_id: string; last_read_at: string };
          if (row?.user_id === peerUserId && row.last_read_at) setPeerReadAt(row.last_read_at);
        },
      )
      .subscribe((status) => {
        // On reconnect, re-sync — realtime may have missed events while down.
        if (status === "SUBSCRIBED") void refetch();
      });

    return () => {
      cancelled = true;
      supabase.removeChannel(ch);
    };
  }, [threadId, peerUserId]);

  return peerReadAt;
}

// ---------------- Offline-resilient mark-as-seen ----------------

const QUEUE_KEY = "ilwir:dm-reads-queue:v1";

type QueuedRead = { thread_id: string; user_id: string; last_read_at: string };

function readQueue(): QueuedRead[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(QUEUE_KEY) ?? "[]") as QueuedRead[];
  } catch {
    return [];
  }
}

function writeQueue(q: QueuedRead[]) {
  if (typeof window === "undefined") return;
  // Keep only the latest per (thread,user) — last_read_at is monotonic.
  const dedup = new Map<string, QueuedRead>();
  for (const r of q) {
    const k = `${r.thread_id}::${r.user_id}`;
    const prev = dedup.get(k);
    if (!prev || prev.last_read_at < r.last_read_at) dedup.set(k, r);
  }
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify([...dedup.values()]));
}

async function flushQueue(): Promise<void> {
  const q = readQueue();
  if (q.length === 0) return;
  const remaining: QueuedRead[] = [];
  for (const row of q) {
    const { error } = await supabase
      .from("dm_reads")
      .upsert(row, { onConflict: "thread_id,user_id" });
    if (error) remaining.push(row);
  }
  writeQueue(remaining);
}

/**
 * Upsert dm_reads.last_read_at; on failure or offline, queue in localStorage
 * and flush on next online/reconnect tick.
 */
export async function markMessageAsSeen(
  threadId: string,
  userId: string,
  at: string = new Date().toISOString(),
): Promise<void> {
  const row: QueuedRead = { thread_id: threadId, user_id: userId, last_read_at: at };
  const isOnline = typeof navigator === "undefined" ? true : navigator.onLine;
  if (!isOnline) {
    writeQueue([...readQueue(), row]);
    return;
  }
  const { error } = await supabase
    .from("dm_reads")
    .upsert(row, { onConflict: "thread_id,user_id" });
  if (error) writeQueue([...readQueue(), row]);
}

/**
 * Mounts a single window 'online' listener that drains the queue, and runs
 * one flush on mount (covers the page-load-after-offline case).
 */
export function useDmReadsQueueFlusher() {
  useEffect(() => {
    void flushQueue();
    const onOnline = () => void flushQueue();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
}

/**
 * IntersectionObserver-driven seen tracker. Attach `register(el, msg)` to
 * each rendered incoming-message bubble; when the latest visible message's
 * created_at exceeds the last seen watermark, dm_reads is upserted.
 */
export function useSeenObserver(
  threadId: string | null,
  userId: string | null,
  peerId: string | null,
) {
  const observerRef = useRef<IntersectionObserver | null>(null);
  const seenMaxRef = useRef<string>(""); // ISO created_at of latest acked msg
  const pendingRef = useRef<string>("");
  const elMetaRef = useRef<WeakMap<Element, { createdAt: string; senderId: string }>>(new WeakMap());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        let candidate = pendingRef.current;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const meta = elMetaRef.current.get(e.target);
          if (!meta) continue;
          // Only count peer messages toward the watermark.
          if (peerId && meta.senderId !== peerId) continue;
          if (meta.createdAt > candidate) candidate = meta.createdAt;
        }
        if (candidate && candidate > seenMaxRef.current && threadId && userId) {
          seenMaxRef.current = candidate;
          pendingRef.current = candidate;
          void markMessageAsSeen(threadId, userId, candidate);
        }
      },
      { threshold: 0.6 },
    );
    observerRef.current = obs;
    return () => {
      obs.disconnect();
      observerRef.current = null;
    };
  }, [threadId, userId, peerId]);

  const register = useCallback(
    (el: HTMLElement | null, msg: { id: string; created_at: string; sender_id: string }) => {
      const obs = observerRef.current;
      if (!obs || !el) return;
      elMetaRef.current.set(el, { createdAt: msg.created_at, senderId: msg.sender_id });
      obs.observe(el);
    },
    [],
  );

  return { register };
}
