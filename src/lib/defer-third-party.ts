/**
 * Defer third-party ad/analytics script injection until AFTER the window
 * `load` event, so a slow or blocked ad network can never hold the page's
 * load event hostage on a cold visit.
 *
 * Returns a cancel function: calling it removes the pending listener/timer
 * and prevents the callback from running.
 */
export function runAfterWindowLoad(fn: () => void, delayMs = 1500): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }
  let timer: number | null = null;
  let cancelled = false;
  const schedule = () => {
    if (cancelled) return;
    if (delayMs > 0) {
      timer = window.setTimeout(() => {
        if (!cancelled) fn();
      }, delayMs);
    } else {
      fn();
    }
  };
  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
  }
  return () => {
    cancelled = true;
    window.removeEventListener("load", schedule);
    if (timer !== null) window.clearTimeout(timer);
  };
}
