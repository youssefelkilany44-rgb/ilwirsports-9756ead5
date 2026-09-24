/**
 * DEF-04 — auth watchdog noise / lifecycle.
 *
 * The 1200ms watchdog in useAuth exists to unstick the UI when authBoot
 * genuinely hangs. Defect: the timer fired UNCONDITIONALLY — every mount,
 * however fast auth answered, logged "watchdog forcing ready" at 1200ms,
 * burying real hang signals in noise.
 *
 * Fix: skip timer + log when auth already resolved (subscription flag or
 * boot state). Hang recovery (setWatchdogReady) preserved verbatim.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, act } from "@testing-library/react";
import React from "react";

const mocks = vi.hoisted(() => ({
  navLog: vi.fn(),
  state: null as any,
  listeners: new Set<(s: any) => void>(),
}));

vi.mock("@/lib/nav-log", () => ({ navLog: (...args: unknown[]) => mocks.navLog(...args) }));

vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => mocks.state,
    subscribe: (fn: (s: any) => void) => {
      mocks.listeners.add(fn);
      return () => {
        mocks.listeners.delete(fn);
      };
    },
    ready: vi.fn().mockResolvedValue(undefined),
    hasOptimisticUser: () => !!mocks.state?.optimisticUser,
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signOut: vi.fn().mockResolvedValue({}) } },
}));

vi.mock("@/lib/deferred-deeplink", () => ({
  consumeDeepLink: vi.fn(),
  peekDeepLink: vi.fn(),
}));

import { useAuth } from "@/lib/auth";

function baseState(over: Record<string, unknown> = {}) {
  return {
    ready: false,
    session: null,
    user: null,
    optimisticUser: null,
    authConfirmed: false,
    ...over,
  };
}

function emit(next: Record<string, unknown>) {
  mocks.state = { ...mocks.state, ...next };
  for (const fn of [...mocks.listeners]) fn(mocks.state);
}

function Probe({ onSnap }: { onSnap: (v: ReturnType<typeof useAuth>) => void }) {
  const v = useAuth();
  onSnap(v);
  return null;
}

function renderAuth() {
  let latest: ReturnType<typeof useAuth> | null = null;
  const utils = render(<Probe onSnap={(v) => (latest = v)} />);
  const snap = () => {
    if (!latest) throw new Error("probe did not render");
    return latest!;
  };
  return { ...utils, snap };
}

const watchdogLogs = () =>
  mocks.navLog.mock.calls.filter((c) => String(c[1] ?? "").includes("watchdog"));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.navLog.mockReset();
  mocks.listeners.clear();
  mocks.state = baseState();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("DEF-04 auth watchdog lifecycle", () => {
  it("resolved-before-timeout: no timer log, loading already false", () => {
    mocks.state = baseState({ ready: true, user: { id: "u1" }, authConfirmed: true });
    const { snap } = renderAuth();
    expect(snap().loading).toBe(false);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(watchdogLogs()).toHaveLength(0);
  });

  it("actual timeout: bounded recovery fires once and unblocks loading", () => {
    const { snap } = renderAuth();
    expect(snap().loading).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1199);
    });
    expect(watchdogLogs()).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(watchdogLogs()).toHaveLength(1);
    expect(snap().loading).toBe(false);
    // No repeats from a single mount.
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(watchdogLogs()).toHaveLength(1);
  });

  it("late valid response still lands — watchdog never overwrites auth state", () => {
    const { snap } = renderAuth();
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(watchdogLogs()).toHaveLength(1);
    expect(snap().user).toBeNull();
    act(() => {
      emit({ ready: true, user: { id: "u1" }, authConfirmed: true });
    });
    expect(snap().user).toMatchObject({ id: "u1" });
    expect(snap().isAuthenticated).toBe(true);
    // The late resolution must not trigger another watchdog cycle.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(watchdogLogs()).toHaveLength(1);
  });

  it("logout/login transitions reflect without watchdog interference", () => {
    mocks.state = baseState({ ready: true, user: { id: "u1" }, authConfirmed: true });
    const { snap } = renderAuth();
    expect(snap().isAuthenticated).toBe(true);
    act(() => {
      emit({ user: null, session: null });
    });
    expect(snap().user).toBeNull();
    expect(snap().isAuthenticated).toBe(false);
    act(() => {
      emit({ user: { id: "u2" }, session: { user: { id: "u2" } } });
    });
    expect(snap().user).toMatchObject({ id: "u2" });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(watchdogLogs()).toHaveLength(0);
  });

  it("unmount before timeout: timer cleaned up, no log, no stray update", () => {
    const { unmount } = renderAuth();
    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(watchdogLogs()).toHaveLength(0);
  });

  it("rapid remounts are independent — a stale timer cannot resolve the new mount", () => {
    const first = renderAuth();
    first.unmount();
    // New mount while the old timer would still be pending.
    mocks.state = baseState({ ready: true, user: { id: "u9" }, authConfirmed: true });
    const second = renderAuth();
    expect(second.snap().user).toMatchObject({ id: "u9" });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(watchdogLogs()).toHaveLength(0);
    expect(second.snap().user).toMatchObject({ id: "u9" });
  });
});
