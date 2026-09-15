/**
 * Unit tests for useRealtimeNotifications resilience:
 *   - exponential backoff timings (2s → 4s → 8s …)
 *   - failure counter resets on successful (re)subscribe
 *   - offline toast appears only after OFFLINE_THRESHOLD (3) failures
 *   - "restored" toast appears on recovery
 *   - reconnect-in-progress guard prevents duplicate manual reconnects
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

vi.mock("@/lib/current-user", () => ({
  currentUserId: async () => "user-1",
}));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn() }));

vi.mock("sonner", () => {
  const fn = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  });
  return { toast: fn };
});
import { toast as toastImport } from "sonner";
const toastFn = toastImport as unknown as ReturnType<typeof vi.fn> & {
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  warning: ReturnType<typeof vi.fn>;
  dismiss: ReturnType<typeof vi.fn>;
};

type Cb = (status: string, err?: unknown) => void;
const subscribeCallbacks: Cb[] = [];
const channels: { removed: boolean }[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => {
      const ch = {
        removed: false,
        on() {
          return ch;
        },
        subscribe(cb: Cb) {
          subscribeCallbacks.push(cb);
          return ch;
        },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel: (ch: { removed: boolean }) => {
      ch.removed = true;
    },
  },
}));

import { useRealtimeNotifications } from "@/hooks/use-realtime-notifications";
import { __resetUserRealtimeHubsForTests } from "@/integrations/supabase/user-realtime-hub";

const wrapper = ({ children }: { children: React.ReactNode }) => {
  const qc = new QueryClient();
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
};

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  subscribeCallbacks.length = 0;
  channels.length = 0;
  __resetUserRealtimeHubsForTests();
  toastFn.mockClear();
  toastFn.success.mockClear();
  toastFn.error.mockClear();
  toastFn.dismiss.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useRealtimeNotifications › backoff & recovery", () => {
  it("retries with exponential backoff (2s, 4s, 8s)", async () => {
    renderHook(() => useRealtimeNotifications(), { wrapper });
    await act(flush);
    expect(subscribeCallbacks.length).toBe(1);

    // 1st failure → retry in 2s
    act(() => subscribeCallbacks[0]("CHANNEL_ERROR"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1999);
    });
    expect(subscribeCallbacks.length).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await flush();
    });
    expect(subscribeCallbacks.length).toBe(2);

    // 2nd failure → 4s
    act(() => subscribeCallbacks[1]("CHANNEL_ERROR"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
      await flush();
    });
    expect(subscribeCallbacks.length).toBe(3);

    // 3rd failure → 8s + offline toast
    act(() => subscribeCallbacks[2]("CHANNEL_ERROR"));
    expect(toastFn.error).toHaveBeenCalledTimes(1);
    expect(toastFn.error.mock.calls[0][0]).toMatch(/offline/i);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
      await flush();
    });
    expect(subscribeCallbacks.length).toBe(4);
  });

  it("cancels a pending retry when the current channel recovers", async () => {
    const { unmount } = renderHook(() => useRealtimeNotifications(), { wrapper });
    await act(flush);

    act(() => subscribeCallbacks[0]("CHANNEL_ERROR"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    act(() => subscribeCallbacks[0]("SUBSCRIBED"));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });

    expect(subscribeCallbacks).toHaveLength(1);
    expect(channels[0].removed).toBe(false);
    // Recovery also resets backoff for a subsequent genuine failure.
    act(() => subscribeCallbacks[0]("CHANNEL_ERROR"));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(subscribeCallbacks).toHaveLength(2);
    unmount();
  });

  it("ignores late CLOSED from the replaced channel after recovery", async () => {
    const { unmount } = renderHook(() => useRealtimeNotifications(), { wrapper });
    await act(flush);
    act(() => subscribeCallbacks[0]("CHANNEL_ERROR"));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    act(() => subscribeCallbacks[1]("SUBSCRIBED"));
    act(() => subscribeCallbacks[0]("CLOSED"));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(subscribeCallbacks).toHaveLength(2);
    expect(channels[1].removed).toBe(false);
    expect(toastFn.error).not.toHaveBeenCalled();
    unmount();
  });

  it("resets failures and shows restored toast on recovery", async () => {
    renderHook(() => useRealtimeNotifications(), { wrapper });
    await act(flush);

    // First a clean SUBSCRIBED so wasConnectedRef = true
    act(() => subscribeCallbacks[0]("SUBSCRIBED"));
    // Then fail 3 times to trigger offline toast
    for (let i = 0; i < 3; i++) {
      act(() => subscribeCallbacks[subscribeCallbacks.length - 1]("CHANNEL_ERROR"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
        await flush();
      });
    }
    expect(toastFn.error).toHaveBeenCalled();

    // Now succeed
    act(() => subscribeCallbacks[subscribeCallbacks.length - 1]("SUBSCRIBED"));
    expect(toastFn.dismiss).toHaveBeenCalledWith("realtime-notifications-offline");
    expect(toastFn.success).toHaveBeenCalledWith("Notifications restored", expect.any(Object));
  });

  it("does not show restored toast after a transient retry before real offline", async () => {
    renderHook(() => useRealtimeNotifications(), { wrapper });
    await act(flush);

    act(() => subscribeCallbacks[0]("SUBSCRIBED"));
    act(() => subscribeCallbacks[0]("CHANNEL_ERROR"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await flush();
    });

    act(() => subscribeCallbacks[1]("SUBSCRIBED"));
    expect(toastFn.error).not.toHaveBeenCalled();
    expect(toastFn.success).not.toHaveBeenCalledWith("Notifications restored", expect.any(Object));
  });

  it("Reconnect action is no-op while a reconnect is already in progress", async () => {
    renderHook(() => useRealtimeNotifications(), { wrapper });
    await act(flush);

    // 3 failures → offline toast w/ action
    for (let i = 0; i < 3; i++) {
      act(() => subscribeCallbacks[subscribeCallbacks.length - 1]("CHANNEL_ERROR"));
      if (i < 2) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
          await flush();
        });
      }
    }
    const toastOpts = toastFn.error.mock.calls[0][1] as {
      action: { onClick: () => void };
    };
    const before = subscribeCallbacks.length;

    // First click triggers a reconnect (subscribeFor pending — never resolves
    // a status yet), second click must be ignored.
    act(() => toastOpts.action.onClick());
    await act(flush);
    const afterFirst = subscribeCallbacks.length;
    expect(afterFirst).toBe(before + 1);

    act(() => toastOpts.action.onClick());
    await act(flush);
    expect(subscribeCallbacks.length).toBe(afterFirst); // guard held
  });
});
