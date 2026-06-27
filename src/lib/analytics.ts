/**
 * Lightweight analytics helper.
 *
 * Events are buffered in-memory, dispatched as a `window` CustomEvent
 * (`ilwir:analytics`) for any subscriber, and best-effort persisted to the
 * `analytics_events` table in Supabase for funnel dashboards.
 */
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/current-user";
import {
  validateEvent,
  type EventProps,
  type KnownEventName,
} from "@/lib/analytics-registry";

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
// Two-layer guard:
//   1. In-memory Set — atomic within a tick; defeats races where realtime +
//      polling deliver overlapping payloads and two callers both pass the
//      localStorage check before either writes.
//   2. localStorage — survives reloads / route changes.
const ONCE_PREFIX = "ilwir.once.";
const seenOnce = new Set<string>();
function persistedOnce(key: string): boolean {
  if (seenOnce.has(key)) return true;
  seenOnce.add(key);
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem(ONCE_PREFIX + key)) return true;
    localStorage.setItem(ONCE_PREFIX + key, String(Date.now()));
  } catch {
    // ignore storage failures — in-memory guard still protects this tab
  }
  return false;
}

// Short-window dedupe for high-frequency events (e.g. status polling firing
// while a realtime UPDATE arrives in the same second). Keyed by caller via
// `track(name, { __dedupe_key, __dedupe_ms })`. Default window: 1500ms.
const recentEvents = new Map<string, number>();
function isRecentDuplicate(key: string, windowMs: number): boolean {
  const now = Date.now();
  const last = recentEvents.get(key);
  if (last && now - last < windowMs) return true;
  recentEvents.set(key, now);
  // Opportunistic GC so the map cannot grow unbounded.
  if (recentEvents.size > 256) {
    for (const [k, t] of recentEvents) {
      if (now - t > 60_000) recentEvents.delete(k);
    }
  }
  return false;
}

// Compile-time-safe overloads: known events MUST pass the exact prop shape
// from `EventProps`. Unknown event names fall through to the loose overload
// so legacy / ad-hoc calls keep working without a hard breakage.
export function track<K extends KnownEventName>(
  name: K,
  ...args: keyof EventProps[K] extends never
    ? [props?: EventProps[K]]
    : [props: EventProps[K]]
): void;
export function track(name: string, props?: Record<string, unknown>): void;
export function track(name: string, props?: Record<string, unknown>) {
  // Optional short-window dedupe: caller can pass `__dedupe_key` (and optional
  // `__dedupe_ms`) to suppress a duplicate fired within the window. Used to
  // ride out races between realtime push + polling refetch.
  if (props && typeof props === "object") {
    const dk = (props as any).__dedupe_key as string | undefined;
    if (dk) {
      const ms = ((props as any).__dedupe_ms as number | undefined) ?? 1500;
      if (isRecentDuplicate(`${name}::${dk}`, ms)) return;
    }
  }
  // Strip internal hints before persisting so they don't leak into storage.
  let cleanProps = props;
  if (props && ("__dedupe_key" in props || "__dedupe_ms" in props)) {
    const { __dedupe_key, __dedupe_ms, ...rest } = props as any;
    void __dedupe_key; void __dedupe_ms;
    cleanProps = rest;
  }
  const event: AnalyticsEvent = { name, props: cleanProps, ts: Date.now() };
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
      console.debug("[analytics]", name, cleanProps ?? {});
      const missing = validateEvent(name, cleanProps as Record<string, unknown> | undefined);
      if (missing.length) {
        // eslint-disable-next-line no-console
        console.warn(`[analytics] "${name}" missing required props:`, missing);
      }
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
    const uid = await currentUserId();
    await supabase.from("analytics_events").insert({
      name: event.name,
      props: (event.props ?? {}) as any,
      user_id: uid,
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
