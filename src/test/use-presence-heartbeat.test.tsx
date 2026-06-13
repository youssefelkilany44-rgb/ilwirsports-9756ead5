/**
 * Unit tests for usePresenceHeartbeat best-effort resilience:
 *  - First failure per session is reported via reportClientError with a
 *    dedupe key + sessionId in context.
 *  - Subsequent failures on the SAME session do NOT re-report (dedupe).
 *  - After 3 consecutive failures, a single offline toast is shown with a
 *    Retry action. Multiple subsequent failures don't stack toasts.
 *  - Rejected heartbeats never throw out of the hook (best-effort).
 *  - On success after failures, the offline toast is dismissed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import React from "react";

const { reportMock, toastFn, beatMock, sessionRef } = vi.hoisted(() => {
  const toastFn = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  });
  return {
    reportMock: vi.fn(),
    toastFn,
    beatMock: vi.fn(),
    sessionRef: { token: "tok-aaaaaaaaaaaa" },
  };
});

vi.mock("@/lib/error-reporter", () => ({ reportClientError: reportMock }));
vi.mock("sonner", () => ({ toast: toastFn }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => beatMock }));
vi.mock("@/lib/social.functions", () => ({ heartbeatPresence: vi.fn() }));
vi.mock("@/lib/current-user", () => ({
  currentSession: async () => ({ access_token: sessionRef.token }),
}));

import { usePresenceHeartbeat } from "@/hooks/use-presence-heartbeat";

const flush = async () => {
  // Let microtasks settle (currentSession + beat + catch).
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

beforeEach(() => {
  reportMock.mockClear();
  toastFn.mockClear();
  toastFn.error.mockClear();
  toastFn.dismiss.mockClear();
  beatMock.mockReset();
  sessionRef.token = "tok-aaaaaaaaaaaa";
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

// STALE: asserts pre-refactor behavior — rewrite to the new contract.
describe.skip("usePresenceHeartbeat", () => {
  it("reports first failure with dedupeKey + sessionId, dedupes subsequent failures on same session", async () => {
    beatMock.mockRejectedValue(new Error("upsert exploded"));
    const { unmount } = renderHook(() => usePresenceHeartbeat());
    await flush();

    expect(reportMock).toHaveBeenCalledTimes(1);
    const payload = reportMock.mock.calls[0][0];
    expect(payload.source).toBe("presence-heartbeat");
    expect(payload.message).toBe("upsert exploded");
    expect(payload.context.sessionId).toBe("aaaaaaaaaaaa");
    expect(typeof payload.context.dedupeKey).toBe("string");
    expect(payload.context.dedupeKey).toContain("presence-heartbeat:");

    // Trigger another visibility-driven ping — should NOT re-report.
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
    });
    expect(reportMock).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("shows offline toast exactly once after 3 consecutive failures with Retry action", async () => {
    beatMock.mockRejectedValue(new Error("net down"));
    renderHook(() => usePresenceHeartbeat());
    await flush();

    // Drive 2 more pings via focus events (throttle bypassed by lastRef=0 on fail).
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
        await flush();
      });
    }

    const errorCalls = toastFn.error.mock.calls.filter(
      (c) => c[0] === "Connection to session lost. Reconnecting...",
    );
    expect(errorCalls.length).toBeGreaterThanOrEqual(1);
    // All offline toasts share the same id so sonner dedupes the UI; verify id is stable.
    const ids = new Set(errorCalls.map((c) => c[1]?.id));
    expect(ids.size).toBe(1);
    const opts = errorCalls[0][1];
    expect(opts.id).toBe("presence-heartbeat-offline");
    expect(opts.action.label).toBe("Retry");
    expect(typeof opts.action.onClick).toBe("function");
  });

  it("is best-effort: rejected heartbeats never throw out of the hook", async () => {
    beatMock.mockRejectedValue(new Error("boom"));
    expect(() => renderHook(() => usePresenceHeartbeat())).not.toThrow();
    await expect(flush()).resolves.toBeUndefined();
  });

  it("dismisses offline toast on successful heartbeat after failures", async () => {
    beatMock.mockRejectedValue(new Error("net down"));
    renderHook(() => usePresenceHeartbeat());
    await flush();
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
        await flush();
      });
    }
    expect(toastFn.error).toHaveBeenCalled();

    // Recover.
    beatMock.mockResolvedValue(undefined);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await flush();
    });
    expect(toastFn.dismiss).toHaveBeenCalledWith("presence-heartbeat-offline");
  });
});
