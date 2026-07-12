import { useSyncExternalStore } from "react";
import { isServerHiccupError, extractStatus } from "@/lib/query-client";

type Jsonish = unknown;

export type ServerFnDebugSnapshot = {
  id: string;
  at: string;
  endpoint: string;
  attempt: number;
  maxAttempts: number;
  status: "pending" | "success" | "retrying" | "soft-fallback" | "error";
  httpStatus: number | null;
  responsePayload: Jsonish;
  exception: string | null;
  nextRetryInMs: number | null;
  countThisSession: number;
};

type RetryOptions<T> = {
  fallback?: T | ((error: unknown, lastPayload: unknown) => T);
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  retryOnSoftFallback?: boolean;
};

const listeners = new Set<() => void>();
let lastSnapshot: ServerFnDebugSnapshot | null = null;

function emit(snapshot: ServerFnDebugSnapshot) {
  lastSnapshot = snapshot;
  listeners.forEach((listener) => listener());
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("ilwir:serverfn-debug", { detail: snapshot }));
    } catch {
      // Debug events must never affect UI flow.
    }
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return lastSnapshot;
}

function getServerSnapshot() {
  return null;
}

export function useServerFnDebugSnapshot() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function getLastServerFnDebugSnapshot() {
  return lastSnapshot;
}

export function resetServerFnDebugForTests() {
  lastSnapshot = null;
  listeners.forEach((listener) => listener());
}

function payloadStatus(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const direct = p.status ?? p.httpStatus ?? p.statusCode;
  return typeof direct === "number" ? direct : null;
}

export function isServerFnSoftFallback(payload: unknown): boolean {
  return (
    !!payload &&
    typeof payload === "object" &&
    (payload as Record<string, unknown>).fallback === true
  );
}

function exceptionMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function sessionCount(endpoint: string): number {
  if (typeof window === "undefined") return 1;
  const key = `ilwir.serverfn.500.${endpoint}`;
  try {
    const next = Number(sessionStorage.getItem(key) ?? "0") + 1;
    sessionStorage.setItem(key, String(next));
    return next;
  } catch {
    return 1;
  }
}

function emit500Telemetry(
  endpoint: string,
  status: number | null,
  error: unknown,
  payload: unknown,
) {
  const count = sessionCount(endpoint);
  void import("@/lib/analytics")
    .then(({ track }) => {
      track("serverfn_500_frequency", {
        endpoint,
        status: status ?? 500,
        count,
        error_type: error instanceof Error ? error.name : "SERVER_FN_500",
        message: exceptionMessage(error).slice(0, 180),
        fallback: isServerFnSoftFallback(payload),
        __dedupe_key: `${endpoint}:${count}`,
        __dedupe_ms: 250,
      });
    })
    .catch(() => {});
  return count;
}

function shouldRetry(error: unknown, payload: unknown): boolean {
  const status = payloadStatus(payload) ?? extractStatus(error);
  if (status && status >= 500) return true;
  if (isServerFnSoftFallback(payload)) return true;
  return isServerHiccupError(error);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(attemptIndex: number, initialDelayMs: number, maxDelayMs: number) {
  const base = Math.min(initialDelayMs * 2 ** attemptIndex, maxDelayMs);
  const jitter = Math.round(base * 0.12 * Math.random());
  return base + jitter;
}

export async function callServerFnWithRetry<T>(
  endpoint: string,
  call: () => Promise<T>,
  options: RetryOptions<T> = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const maxAttempts = maxRetries + 1;
  const initialDelayMs = options.initialDelayMs ?? 650;
  const maxDelayMs = options.maxDelayMs ?? 6_000;
  const retryOnSoftFallback = options.retryOnSoftFallback ?? true;
  let lastError: unknown = null;
  let lastPayload: unknown = null;
  let lastCount = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    emit({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      endpoint,
      attempt: attempt + 1,
      maxAttempts,
      status: "pending",
      httpStatus: null,
      responsePayload: null,
      exception: null,
      nextRetryInMs: null,
      countThisSession: lastCount,
    });

    try {
      const result = await call();
      lastPayload = result;
      const status = payloadStatus(result);
      const softFallback = isServerFnSoftFallback(result);

      if (softFallback && retryOnSoftFallback && attempt < maxAttempts - 1) {
        const error = new Error(`Server function ${endpoint} returned soft fallback`);
        lastError = error;
        lastCount = emit500Telemetry(endpoint, status, error, result);
        const nextRetryInMs = retryDelay(attempt, initialDelayMs, maxDelayMs);
        emit({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          at: new Date().toISOString(),
          endpoint,
          attempt: attempt + 1,
          maxAttempts,
          status: "retrying",
          httpStatus: status,
          responsePayload: result,
          exception: error.message,
          nextRetryInMs,
          countThisSession: lastCount,
        });
        await delay(nextRetryInMs);
        continue;
      }

      emit({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
        endpoint,
        attempt: attempt + 1,
        maxAttempts,
        status: softFallback ? "soft-fallback" : "success",
        httpStatus: status,
        responsePayload: result,
        exception: null,
        nextRetryInMs: null,
        countThisSession: lastCount,
      });
      return result;
    } catch (error) {
      lastError = error;
      const status = extractStatus(error) ?? null;
      if (status && status >= 500) {
        lastCount = emit500Telemetry(endpoint, status, error, lastPayload);
      }
      const retryable = shouldRetry(error, lastPayload);
      if (retryable && attempt < maxAttempts - 1) {
        const nextRetryInMs = retryDelay(attempt, initialDelayMs, maxDelayMs);
        emit({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          at: new Date().toISOString(),
          endpoint,
          attempt: attempt + 1,
          maxAttempts,
          status: "retrying",
          httpStatus: status,
          responsePayload: lastPayload,
          exception: exceptionMessage(error),
          nextRetryInMs,
          countThisSession: lastCount,
        });
        await delay(nextRetryInMs);
        continue;
      }
      break;
    }
  }

  if ("fallback" in options) {
    const fallback =
      typeof options.fallback === "function"
        ? (options.fallback as (error: unknown, lastPayload: unknown) => T)(lastError, lastPayload)
        : options.fallback;
    emit({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      endpoint,
      attempt: maxAttempts,
      maxAttempts,
      status: "soft-fallback",
      httpStatus: extractStatus(lastError) ?? payloadStatus(lastPayload),
      responsePayload: fallback,
      exception: lastError ? exceptionMessage(lastError) : null,
      nextRetryInMs: null,
      countThisSession: lastCount,
    });
    return fallback as T;
  }

  emit({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    endpoint,
    attempt: maxAttempts,
    maxAttempts,
    status: "error",
    httpStatus: extractStatus(lastError) ?? null,
    responsePayload: lastPayload,
    exception: lastError ? exceptionMessage(lastError) : "Unknown server function failure",
    nextRetryInMs: null,
    countThisSession: lastCount,
  });
  throw lastError ?? new Error(`Server function ${endpoint} failed`);
}
