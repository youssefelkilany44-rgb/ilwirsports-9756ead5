/**
 * Lightweight analytics helper.
 *
 * Events are buffered in-memory, dispatched as a `window` CustomEvent
 * (`ilwir:analytics`) for any subscriber, and best-effort persisted to the
 * `analytics_events` table in Supabase for funnel dashboards.
 */
import { supabase } from "@/integrations/supabase/client";

export type AnalyticsEvent = {
  name: string;
  props?: Record<string, unknown>;
  ts: number;
};

const buffer: AnalyticsEvent[] = [];
const MAX_BUFFER = 200;

// Per-tab session id used to dedupe / group events.
let sessionId: string | null = null;
function getSessionId() {
  if (typeof window === "undefined") return "ssr";
  if (sessionId) return sessionId;
  try {
    const k = "ilwir.analytics.sid";
    let s = sessionStorage.getItem(k);
    if (!s) {
      s =
        (crypto.randomUUID?.() as string) ??
        `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(k, s);
    }
    sessionId = s;
    return s;
  } catch {
    sessionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return sessionId;
  }
}

// Idempotency guard: event keys that should only ever fire once per browser.
const ONCE_PREFIX = "ilwir.once.";
function persistedOnce(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem(ONCE_PREFIX + key)) return true;
    localStorage.setItem(ONCE_PREFIX + key, String(Date.now()));
  } catch {
    // ignore storage failures — fall through and allow tracking
  }
  return false;
}

export function track(name: string, props?: Record<string, unknown>) {
  const event: AnalyticsEvent = { name, props, ts: Date.now() };
  buffer.push(event);
  if (buffer.length > MAX_BUFFER) buffer.shift();

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("ilwir:analytics", { detail: event }));
    } catch {
      // ignore
    }
    if (import.meta.env?.DEV) {
      // eslint-disable-next-line no-console
      console.debug("[analytics]", name, props ?? {});
    }

    // Fire-and-forget persistence. Never block the UI or surface errors.
    void persist(event);
  }
}

/**
 * Track an event at most once per browser, keyed by `key`.
 * Returns true if the event was tracked, false if it was a duplicate.
 */
export function trackOnce(
  key: string,
  name: string,
  props?: Record<string, unknown>,
): boolean {
  if (persistedOnce(key)) return false;
  track(name, props);
  return true;
}

async function persist(event: AnalyticsEvent) {
  try {
    const { data } = await supabase.auth.getUser();
    await supabase.from("analytics_events").insert({
      name: event.name,
      props: (event.props ?? {}) as Record<string, unknown>,
      user_id: data.user?.id ?? null,
      session_id: getSessionId(),
      path: typeof location !== "undefined" ? location.pathname : null,
    });
  } catch {
    // Analytics must never break the app.
  }
}

export function getAnalyticsBuffer(): readonly AnalyticsEvent[] {
  return buffer;
}

export function getLastEvent(): AnalyticsEvent | null {
  return buffer.length ? buffer[buffer.length - 1] : null;
}

export function __resetAnalyticsBufferForTests() {
  buffer.length = 0;
}
