/**
 * 021 T031 / FR-017 — a typed KPI result for the admin dashboard. Every outcome is a named state, so a
 * failed or lapsed read can never render as a blank grid or as a zero. Pure: the caller supplies the
 * auth-lapse and connectivity facts.
 */
export type KpiState = "ok" | "empty" | "error" | "auth_lapse" | "offline";

export type KpiResult<T> = {
  state: KpiState;
  value: T | null;
  message: string | null;
  /** Stamped by kpiServerResult on the server: when the read was made. Absent on client-only results. */
  asOf?: string;
};

/** A payload that is absent is `empty`, never an invented `ok` with zero values. */
export function kpiFromPayload<T>(payload: T | null | undefined): KpiResult<T> {
  if (payload === null || payload === undefined) return { state: "empty", value: null, message: null };
  return { state: "ok", value: payload, message: null };
}

/**
 * A failed read is classified in a fixed order: an expired session first (sign in again), then no
 * connectivity (figures may be stale, so they are hidden), then a generic error that keeps its message.
 */
export function kpiFromFailure<T>(
  error: unknown,
  context: { authLapsed: boolean; online: boolean },
): KpiResult<T> {
  if (context.authLapsed) return { state: "auth_lapse", value: null, message: null };
  if (!context.online) return { state: "offline", value: null, message: null };
  const message = error instanceof Error && error.message ? error.message : "Analytics could not be loaded.";
  return { state: "error", value: null, message };
}

/**
 * Server side (021 T031): a KPI server function returns this, so the typed state is decided where the data is read.
 * A null payload is "empty"; anything else is "ok". `asOf` is the time of the read.
 */
export function kpiServerResult<T>(payload: T | null | undefined, asOf: string = new Date().toISOString()): KpiResult<T> {
  return { ...kpiFromPayload(payload), asOf };
}
