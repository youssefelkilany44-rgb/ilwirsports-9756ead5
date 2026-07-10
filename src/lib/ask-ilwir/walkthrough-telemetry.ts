/**
 * Lightweight telemetry for the /deep/walkthrough/$id CTA.
 *
 * Emits `walkthrough.<event>` breadcrumbs to the shared client error
 * reporter (which posts to /api/public/log-error). Best-effort: never
 * throws, always safe on the server.
 *
 * Events:
 *  - unknown_target  → id not in the walkthrough registry
 *  - cta_click       → user tapped the destination CTA
 *  - cta_timeout     → navigation didn't leave the page within LOADING_TIMEOUT_MS
 *  - cta_retry       → user clicked the CTA again after a timeout
 *  - fetch_failed    → error boundary reset (guide failed to load)
 */
import { reportClientError } from "@/lib/error-reporter";

export const LOADING_TIMEOUT_MS = 6000;

export type WalkthroughEvent =
  | "unknown_target"
  | "cta_click"
  | "cta_timeout"
  | "cta_retry"
  | "fetch_failed";

export type WalkthroughTelemetryPayload = {
  event: WalkthroughEvent;
  id: string;
  target?: string;
  from?: string;
  locale?: string;
  extra?: Record<string, unknown>;
};

let sink: ((p: WalkthroughTelemetryPayload) => void) | null = null;

/** Test hook: install a synchronous sink to observe events. */
export function __setWalkthroughTelemetrySink(
  fn: ((p: WalkthroughTelemetryPayload) => void) | null,
) {
  sink = fn;
}

export function reportWalkthroughEvent(p: WalkthroughTelemetryPayload): void {
  try {
    sink?.(p);
  } catch {
    /* noop */
  }
  try {
    void reportClientError({
      source: `walkthrough.${p.event}`,
      message: `walkthrough:${p.event} id=${p.id}`,
      route: typeof window !== "undefined" ? window.location.pathname : null,
      context: {
        id: p.id,
        target: p.target ?? null,
        from: p.from ?? null,
        locale: p.locale ?? null,
        ...(p.extra ?? {}),
      },
    });
  } catch {
    /* best-effort */
  }
}
