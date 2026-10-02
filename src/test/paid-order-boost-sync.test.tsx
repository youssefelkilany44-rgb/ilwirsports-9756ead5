import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({ boostFn: vi.fn() }));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: () => mocks.boostFn };
});
vi.mock("@/lib/store-boosts.functions", () => ({ getMyActiveBoost: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (k: string) => k }) }));

import {
  BOOST_ACTIVATION_POLL_MS,
  BOOST_ACTIVATION_WINDOW_MS,
  MY_ACTIVE_BOOST_KEY,
  usePaidOrderBoostSync,
} from "@/components/store/BoostBanner";

const BOOST = { id: "b1", multiplier: 2, expiresAt: "2099-01-01T00:00:00Z", source: "store", orderId: "o1", msRemaining: 1 };

function setup(props: Parameters<typeof usePaidOrderBoostSync>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook((p: typeof props) => usePaidOrderBoostSync(p), { wrapper, initialProps: props });
  return { client, invalidate, hook };
}
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: false }); mocks.boostFn.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("usePaidOrderBoostSync", () => {
  it("invalidates both boost keys on a paid order and stops 5s polling once the boost is active", async () => {
    mocks.boostFn.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(BOOST);
    const { invalidate, hook } = setup({ orderId: "o1", paid: true, hasBoost: true, signedIn: true });
    await flush();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MY_ACTIVE_BOOST_KEY });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["store", "active-boost"] });
    expect(hook.result.current.state).toBe("activating");

    for (let i = 0; i < 6 && hook.result.current.state !== "active"; i++) await flush(BOOST_ACTIVATION_POLL_MS);
    expect(hook.result.current).toEqual({ state: "active", multiplier: 2 });
    const callsWhenActive = mocks.boostFn.mock.calls.length;
    expect(callsWhenActive).toBeGreaterThanOrEqual(3);

    await flush(BOOST_ACTIVATION_POLL_MS * 4);
    expect(mocks.boostFn.mock.calls.length).toBe(callsWhenActive);
  });

  it("gives up fast polling after two minutes and reports a delayed activation", async () => {
    mocks.boostFn.mockResolvedValue(null);
    const { hook } = setup({ orderId: "o1", paid: true, hasBoost: true, signedIn: true });
    await flush();
    await flush(BOOST_ACTIVATION_WINDOW_MS + BOOST_ACTIVATION_POLL_MS);
    expect(hook.result.current.state).toBe("delayed");
    const calls = mocks.boostFn.mock.calls.length;
    expect(calls).toBeLessThanOrEqual(BOOST_ACTIVATION_WINDOW_MS / BOOST_ACTIVATION_POLL_MS + 2);
    await flush(BOOST_ACTIVATION_POLL_MS * 6);
    expect(mocks.boostFn.mock.calls.length).toBe(calls);
  });

  it("still invalidates boost keys for a paid order without a boost, but never polls", async () => {
    const { invalidate, hook } = setup({ orderId: "o2", paid: true, hasBoost: false, signedIn: true });
    await flush(BOOST_ACTIVATION_POLL_MS * 3);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MY_ACTIVE_BOOST_KEY });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["store", "active-boost"] });
    expect(mocks.boostFn).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe("idle");
  });

  it("does nothing before payment is confirmed", async () => {
    const { invalidate } = setup({ orderId: "o3", paid: false, hasBoost: true, signedIn: true });
    await flush(BOOST_ACTIVATION_POLL_MS * 2);
    expect(invalidate).not.toHaveBeenCalled();
    expect(mocks.boostFn).not.toHaveBeenCalled();
  });
});
