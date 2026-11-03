import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** Coalesce bursts while guaranteeing a refresh during a sustained stream. */
export function createRealtimeInvalidator(qc: QueryClient) {
  const pending = new Map<string, { timer: number; maximum: number }>();

  const invalidate = (queryKey: QueryKey) => {
    const key = JSON.stringify(queryKey);
    const existing = pending.get(key);
    const flush = () => {
      const timers = pending.get(key);
      if (!timers) return;
      window.clearTimeout(timers.timer);
      window.clearTimeout(timers.maximum);
      pending.delete(key);
      void qc.invalidateQueries({ queryKey });
    };
    if (existing) {
      window.clearTimeout(existing.timer);
      existing.timer = window.setTimeout(flush, 100);
      return;
    }
    pending.set(key, {
      timer: window.setTimeout(flush, 100),
      maximum: window.setTimeout(flush, 500),
    });
  };

  const clear = () => {
    for (const { timer, maximum } of pending.values()) {
      window.clearTimeout(timer);
      window.clearTimeout(maximum);
    }
    pending.clear();
  };

  return { invalidate, clear };
}

/** Reconcile after visibility returns and at a bounded interval while visible. */
export function startVisibleReconciliation(reconcile: () => void, intervalMs = 15_000): () => void {
  let stopped = false;
  const runWhenVisible = () => {
    if (!stopped && document.visibilityState === "visible") reconcile();
  };
  const timer = window.setInterval(runWhenVisible, intervalMs);
  document.addEventListener("visibilitychange", runWhenVisible);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", runWhenVisible);
  };
}
