import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getClientUserId } from "@/lib/require-auth-client";
import { readForSessionActor } from "@/lib/session-query-actor";
import { latestReadCursor, readCursorMicros } from "@/lib/chat-read-cursor";
import { authBoot } from "@/lib/auth-boot";

type VisibleMessage = { id: string; created_at: string; sender_id: string; eligible?: boolean };

/** A read cursor can advance only to an observed incoming, persisted message. */
export function useVisibleChatRead(
  scope: string | null,
  actor: string | null,
  write: (at: string) => Promise<void>,
) {
  const qc = useQueryClient();
  const state = useMemo(() => ({
    write,
    records: new Map<string, { element: HTMLElement; message: VisibleMessage }>(),
    observer: null as IntersectionObserver | null,
    resume: () => {},
  }), [scope, actor]);
  state.write = write;

  const register = useCallback((element: HTMLElement | null, message: VisibleMessage) => {
    const previous = state.records.get(message.id);
    if (previous) state.observer?.unobserve(previous.element);
    state.records.delete(message.id);
    if (!element || message.eligible === false || message.sender_id === actor || readCursorMicros(message.created_at) === null) return;
    state.records.set(message.id, { element, message });
    state.observer?.observe(element);
  }, [state, actor]);

  useEffect(() => {
    if (!scope || !actor || typeof IntersectionObserver === "undefined") return;
    let disposed = false;
    let identityChanged = false;
    const unsubscribe = authBoot.subscribe(() => { if (getClientUserId() !== actor) identityChanged = true; });
    let running = false;
    let pending: string | null = null;
    let acknowledged: string | null = null;
    let failedCursor: string | null = null;
    const current = () => !disposed && !identityChanged && getClientUserId() === actor;
    const foreground = () => !document.hidden && document.hasFocus();
    const flush = async () => {
      if (running || !current() || !foreground() || !pending || pending === acknowledged || pending === failedCursor) return;
      running = true;
      let attempted: string | null = null;
      try {
        while (current() && foreground() && pending && pending !== acknowledged) {
          const cursor = pending;
          attempted = cursor;
          await readForSessionActor(actor, () => state.write(cursor));
          if (!current()) return;
          acknowledged = latestReadCursor(acknowledged, cursor);
          void qc.invalidateQueries({ queryKey: ["chats-unread", actor], exact: true }, { cancelRefetch: false });
        }
      } catch {
        // Preserve the observed cursor; retry on online/focus/new observation, not a loop.
        failedCursor = attempted;
      } finally { running = false; }
    };
    const observer = new IntersectionObserver((entries) => {
      if (!current() || !foreground()) return;
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.6) continue;
        const record = [...state.records.values()].find((r) => r.element === entry.target);
        if (record) pending = latestReadCursor(pending, record.message.created_at);
      }
      void flush();
    }, { threshold: 0.6 });
    state.observer = observer;
    for (const { element } of state.records.values()) observer.observe(element);
    const resume = () => {
      if (!current() || !foreground()) return;
      failedCursor = null;
      // Re-observe actual elements: a pre-background intersection may now be stale.
      for (const { element } of state.records.values()) { observer.unobserve(element); observer.observe(element); }
      void flush();
    };
    state.resume = resume;
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      unsubscribe();
      observer.disconnect();
      state.observer = null;
      state.resume = () => {};
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [state, scope, actor, qc]);
  const retry = useCallback(() => state.resume(), [state]);
  return { register, retry };
}
