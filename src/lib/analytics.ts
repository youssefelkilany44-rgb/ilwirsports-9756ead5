/**
 * Lightweight analytics helper.
 *
 * Events are buffered in-memory, dispatched as a `window` CustomEvent
 * (`ilwir:analytics`) for any subscriber, and best-effort persisted to the
 * `analytics_events` table in Supabase for funnel dashboards.
 */
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import {
  analyticsActorStillCurrent,
  captureAnalyticsContext,
  readAnalyticsAdsConsent,
  resetAnalyticsContextForTests,
  type AnalyticsEmissionContext,
} from "@/lib/analytics-emission-context";
import { snapshotAnalyticsProps } from "@/lib/analytics-payload";
import { validateEvent, type EventProps, type KnownEventName } from "@/lib/analytics-registry";
import { isAnalyticsWorshipRoute as isWorshipContext } from "@/lib/analytics-route";
import { emitGa4SessionConversion } from "@/lib/ga4-session-conversions";

/**
 * 021 FR-042 — names that can only describe worship behaviour. They are refused
 * even when emitted from a non-worship route (a shared component, a stale tab).
 */
const WORSHIP_EVENT_PREFIXES = ["prayer_", "deen.", "barakah."];
const WORSHIP_EVENT_NAMES = new Set([
  "settings.barakah_toggled",
  "prayer_location_saved",
  "prayer_location_cleared",
]);

function isWorshipEvent(name: string, props?: Record<string, unknown>): boolean {
  if (WORSHIP_EVENT_NAMES.has(name)) return true;
  if (WORSHIP_EVENT_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  const path = props?.path ?? props?.route;
  return typeof path === "string" && isWorshipContext(path);
}

export type AnalyticsEvent = {
  name: string;
  props?: Record<string, unknown>;
  ts: number;
  context: Pick<AnalyticsEmissionContext, "auth" | "sessionId" | "path" | "advertisingConsent">;
};

const buffer: AnalyticsEvent[] = [];
const MAX_BUFFER = 200;

// Idempotency guard: event keys that should only ever fire once per browser.
// Two-layer guard:
//   1. In-memory Set — atomic within a tick; defeats races where realtime +
//      polling deliver overlapping payloads and two callers both pass the
//      localStorage check before either writes.
//   2. localStorage — survives reloads / route changes.
const ONCE_PREFIX = "ilwir.once.";
const seenOnce = new Set<string>();
function persistedOnce(key: string): boolean {  if (seenOnce.has(key)) return true;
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
  ...args: keyof EventProps[K] extends never ? [props?: EventProps[K]] : [props: EventProps[K]]
): void;
export function track(name: string, props?: Record<string, unknown>): void;
export function track(name: string, props?: Record<string, unknown>) {
  // 021 FR-042 — worship is private: no analytics of ANY kind, including global
  // page events. This guard sits before the buffer, the CustomEvent, the debug
  // log and persistence, so no downstream subscriber can observe the visit.
  if (typeof location !== "undefined" && isWorshipContext(location.pathname)) return;
  if (isWorshipEvent(name, props)) return;
  // Synchronous, before callbacks or awaits: later auth changes must never
  // relabel an event or resurrect an old A -> B -> A batch.
  const context = captureAnalyticsContext(authBoot.getState());
  // Optional short-window dedupe: caller can pass `__dedupe_key` (and optional
  // `__dedupe_ms`) to suppress a duplicate fired within the window. Used to
  // ride out races between realtime push + polling refetch.
  if (props && typeof props === "object") {
    const dk = (props as any).__dedupe_key as string | undefined;
    if (dk) {
      const ms = ((props as any).__dedupe_ms as number | undefined) ?? 1500;
      if (isRecentDuplicate(`${context.sessionId}:${name}::${dk}`, ms)) return;
    }
  }
  // Strip internal hints before persisting so they don't leak into storage.
  let cleanProps = props;
  if (props && ("__dedupe_key" in props || "__dedupe_ms" in props)) {
    const { __dedupe_key, __dedupe_ms, ...rest } = props as any;
    void __dedupe_key;
    void __dedupe_ms;
    cleanProps = rest;
  }
  cleanProps = snapshotAnalyticsProps(cleanProps,context.path);
  const event: AnalyticsEvent = Object.freeze({
    name, props: cleanProps, ts: Date.now(),
    // Window subscribers and debug buffers do not need the private actor id.
    context: Object.freeze({
      auth: context.auth, sessionId: context.sessionId,
      path: context.path, advertisingConsent: context.advertisingConsent,
    }),
  });
  buffer.push(event);
  if (buffer.length > MAX_BUFFER) buffer.shift();

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("ilwir:analytics", { detail: event }));
    } catch {
      // ignore
    }
    if (import.meta.env?.DEV) {
      console.debug("[analytics]", name, cleanProps ?? {});
      const missing = validateEvent(name, cleanProps as Record<string, unknown> | undefined);
      if (missing.length) {
        console.warn(`[analytics] "${name}" missing required props:`, missing);
      }
    }

    // Only confirmed join/host outcomes become privacy-minimal GA4 signals.
    // This is downstream of worship exclusion and short-window dedupe, and
    // does not include session, venue, user, phone or payment identifiers.
    // First-party operational analytics and advertising permission are
    // distinct. A future consent grant cannot authorize an older event.
    if (context.advertisingConsent === "granted" &&
        readAnalyticsAdsConsent() === "granted") {
      emitGa4SessionConversion(name, cleanProps);
    }
    // Batched, fire-and-forget persistence. Never block the UI or surface errors.
    enqueuePersist(event, context);
  }
}

/**
 * Track an event at most once per browser, keyed by `key`.
 * Returns true if the event was tracked, false if it was a duplicate.
 */
export function trackOnce(key: string, name: string, props?: Record<string, unknown>): boolean {
  if (persistedOnce(key)) return false;
  track(name, props);
  return true;
}

// ---------------------------------------------------------------------------
// Batched DB persistence. One array insert per flush instead of one insert per
// track() call. Flushes every 15s, when ≥20 events are queued, and when the
// page is hidden. A failed flush drops that batch (no retry storm) and pauses
// flushing for 60s so an overloaded database is not hammered further.
// ---------------------------------------------------------------------------
type PendingRow = {
  name: string;
  props: Record<string, unknown>;
  session_id: string;
  path: string | null;
  user_id: string | null;
  created_at: string;
  context: AnalyticsEmissionContext;
};

const FLUSH_INTERVAL_MS = 15_000;
const FLUSH_AT = 20;
const MAX_PENDING = 200;
const FAILURE_PAUSE_MS = 60_000;
// High-volume perf events: drop entirely, or keep a random sample.
const DROP_PERSIST = new Set(["perf.image_load"]);
const PERSIST_SAMPLE_RATE: Record<string, number> = { "perf.tab_switch_tti": 0.1 };

let pending: PendingRow[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let pausedUntil = 0;
let lifecycleBound = false;
let flushInFlight: Promise<void> | null = null;
const persistenceHealth = {
  persisted: 0,
  droppedStaleActor: 0,
  droppedUnconfirmedActor: 0,
  droppedOverflow: 0,
  failedBatches: 0,
};

function shouldPersist(name: string): boolean {
  if (DROP_PERSIST.has(name)) return false;
  const rate = PERSIST_SAMPLE_RATE[name];
  if (rate !== undefined) return Math.random() < rate;
  return true;
}

function bindLifecycle() {
  if (lifecycleBound || typeof window === "undefined") return;
  lifecycleBound = true;
  try {
    window.addEventListener("pagehide", () => void flushAnalytics());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flushAnalytics();
    });
  } catch {
    // ignore
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushAnalytics();
  }, FLUSH_INTERVAL_MS);
}

function enqueuePersist(event: AnalyticsEvent, context: AnalyticsEmissionContext) {
  if (!shouldPersist(event.name)) return;
  // 021 FR-042 — second gate: even an event emitted from another surface that
  // carries a worship path must never reach the database.
  const path = event.context.path;
  if (path && isWorshipContext(path)) return;
  bindLifecycle();
  pending.push({
    name: event.name,
    props: event.props ?? {},
    session_id: context.sessionId,
    user_id: context.userId,
    created_at: new Date(event.ts).toISOString(),
    context,
    path,
  });
  if (pending.length > MAX_PENDING) {
    persistenceHealth.droppedOverflow += pending.length - MAX_PENDING;
    pending.splice(0, pending.length - MAX_PENDING);
  }
  if (pending.length >= FLUSH_AT) void flushAnalytics();
  else scheduleFlush();
}

/**
 * Flush only rows from the current, confirmed actor tenure. Do not reattribute
 * stale rows or retry an ambiguous failed insert. Existing RLS remains the
 * final boundary if the SDK token changes while the request is in flight.
 */
export function flushAnalytics(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (flushInFlight) return flushInFlight;
  if (pending.length === 0) return Promise.resolve();
  if (Date.now() < pausedUntil) {
    scheduleFlush();
    return Promise.resolve();
  }
  const actor = authBoot.getState();
  const batch = pending.filter((row) => {
    if (row.context.auth === "unconfirmed") {
      persistenceHealth.droppedUnconfirmedActor++;
      return false;
    }
    if (!analyticsActorStillCurrent(row.context, actor)) {
      persistenceHealth.droppedStaleActor++;
      return false;
    }
    return true;
  });
  pending = [];
  if (batch.length === 0) return Promise.resolve();
  flushInFlight = (async () => {
    try {
      const rows = batch.map(({ context, ...row }) => ({
        ...row,
        props: {
          ...row.props,
          __analytics: {
            version: 2,
            timestamp_basis: "client_emitted",
            auth: context.auth,
            advertising_consent: context.advertisingConsent,
          },
        },
      }));
      const { error } = await supabase.from("analytics_events").insert(rows as any);
      if (error) throw error;
      persistenceHealth.persisted += rows.length;
    } catch {
      // Nonblocking and bounded; an unknown insert outcome is not safe to retry.
      persistenceHealth.failedBatches++;
      pausedUntil = Date.now() + FAILURE_PAUSE_MS;
    }
  })().finally(() => {
    flushInFlight = null;
    if (pending.length > 0) scheduleFlush();
  });
  return flushInFlight;
}

/** Aggregate diagnostics only; no actor ids, payloads or private paths. */
export function getAnalyticsPersistenceHealth() {
  return { ...persistenceHealth, pending: pending.length, inFlight: flushInFlight !== null };
}

export function __getPendingAnalyticsForTests(): readonly PendingRow[] {
  return pending;
}

export function getAnalyticsBuffer(): readonly AnalyticsEvent[] {
  return buffer;
}

export function getLastEvent(): AnalyticsEvent | null {
  return buffer.length ? buffer[buffer.length - 1] : null;
}

export function __resetAnalyticsBufferForTests() {
  buffer.length = 0;
  pending = [];
  pausedUntil = 0;
  resetAnalyticsContextForTests();
  for (const key of Object.keys(persistenceHealth) as (keyof typeof persistenceHealth)[]) {
    persistenceHealth[key] = 0;
  }
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}
