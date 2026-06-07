import { useEffect, useState } from "react";
import type { AnalyticsEvent } from "@/lib/analytics";

const FLAG_KEY = "ilwir.debug.analytics";

export function isAnalyticsDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAnalyticsDebugEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (on) localStorage.setItem(FLAG_KEY, "1");
    else localStorage.removeItem(FLAG_KEY);
    window.dispatchEvent(new CustomEvent("ilwir:analytics-debug-toggle", { detail: on }));
  } catch {
    // ignore
  }
}

/**
 * Floating overlay that shows the most recent analytics events.
 * Only renders when the `ilwir.debug.analytics` localStorage flag is "1".
 * Toggle via the admin analytics page — no code changes required.
 */
export function AnalyticsDebugOverlay() {
  const [enabled, setEnabled] = useState(false);
  const [events, setEvents] = useState<AnalyticsEvent[]>([]);

  useEffect(() => {
    setEnabled(isAnalyticsDebugEnabled());
    const onToggle = (e: Event) =>
      setEnabled(Boolean((e as CustomEvent<boolean>).detail));
    const onEvent = (e: Event) => {
      const evt = (e as CustomEvent<AnalyticsEvent>).detail;
      // Defer state update so we don't setState during another component's render
      // (analytics events are often dispatched synchronously from render paths).
      queueMicrotask(() => {
        setEvents((prev) => [...prev.slice(-19), evt]);
      });
    };
    window.addEventListener("ilwir:analytics-debug-toggle", onToggle);
    window.addEventListener("ilwir:analytics", onEvent);
    return () => {
      window.removeEventListener("ilwir:analytics-debug-toggle", onToggle);
      window.removeEventListener("ilwir:analytics", onEvent);
    };
  }, []);

  if (!enabled) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] max-h-[40vh] w-80 overflow-auto rounded-lg border border-border bg-card/95 p-3 font-mono text-[10px] text-foreground shadow-lg backdrop-blur">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold uppercase tracking-wider text-muted-foreground">
          Analytics ({events.length})
        </span>
        <button
          onClick={() => setAnalyticsDebugEnabled(false)}
          className="text-muted-foreground hover:text-foreground"
          aria-label="Close debug overlay"
        >
          ×
        </button>
      </div>
      {events.length === 0 ? (
        <p className="text-muted-foreground">Waiting for events…</p>
      ) : (
        <ul className="space-y-1">
          {events
            .slice()
            .reverse()
            .map((e, i) => (
              <li key={`${e.ts}-${i}`} className="border-b border-border/40 pb-1">
                <span className="text-emerald-400">{e.name}</span>
                {e.props && Object.keys(e.props).length > 0 && (
                  <pre className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                    {JSON.stringify(e.props, null, 0)}
                  </pre>
                )}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
