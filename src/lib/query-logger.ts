import { reportClientError } from "@/lib/error-reporter";
import { isBackendUnavailableError } from "@/lib/query-client";

/**
 * Structured logger for React Query failures. Captures the queryKey,
 * a normalized error message, and forwards the report to the central
 * client-error pipeline so production crashes are diagnosable.
 *
 * Timeouts, aborts, network failures and 5xx mean the backend is overloaded;
 * those are console-only so we never write telemetry to a struggling DB.
 */
export function logQueryError(
  queryKey: readonly unknown[],
  error: unknown,
  meta?: { source?: string; extra?: Record<string, unknown> },
) {
  const e = error as any;
  const message = typeof e?.message === "string" ? e.message : String(error);
  const stack = typeof e?.stack === "string" ? e.stack : null;
  const status =
    typeof e?.status === "number"
      ? e.status
      : typeof e?.statusCode === "number"
        ? e.statusCode
        : undefined;
  const details = {
    queryKey,
    message,
    status,
    source: meta?.source ?? "query",
    ...(meta?.extra ?? {}),
  };

  if (isBackendUnavailableError(error)) {
    console.warn("[query-error] backend unavailable; not reported", details);
    return;
  }

  console.error("[query-error]", details);

  if (typeof window !== "undefined") {
    void reportClientError({
      source: meta?.source ?? "react-query",
      message: `[${JSON.stringify(queryKey)}] ${message}`,
      stack,
      context: { queryKey, status, ...(meta?.extra ?? {}) },
    });
  }
}
