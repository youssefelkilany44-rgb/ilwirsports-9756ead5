/**
 * Lightweight analytics helper.
 *
 * Events are buffered in-memory and dispatched as a `window` CustomEvent
 * (`ilwir:analytics`) so any future provider (Segment, PostHog, GA, etc.)
 * can subscribe without refactoring call sites. In dev we also log to the
 * console so engineers can verify firing.
 */

export type AnalyticsEvent = {
  name: string;
  props?: Record<string, unknown>;
  ts: number;
};

const buffer: AnalyticsEvent[] = [];
const MAX_BUFFER = 200;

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
  }
}

export function getAnalyticsBuffer(): readonly AnalyticsEvent[] {
  return buffer;
}

export function __resetAnalyticsBufferForTests() {
  buffer.length = 0;
}
