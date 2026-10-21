// 021 T052 / PIP 09-09 — the client never awards a boost. A paid Power-Up order is "activating" until the server grant
// appears, "delayed" after the bounded window, and "error" when the read fails. An account change or a sign-out never
// carries the previous account's boost or pending marker.
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({ boostFn: vi.fn(), user: { id: "user-1" } as { id: string } | null }));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: () => mocks.boostFn };
});
vi.mock("@/lib/store-boosts.functions", () => ({ getMyActiveBoost: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (k: string) => k }) }));

import {
  isBoostPending,
  markBoostPending,
  useMyActiveBoost,
  usePaidOrderBoostSync,
} from "@/components/store/BoostBanner";

const BOOST = { id: "b1", multiplier: 2, expiresAt: "2099-01-01T00:00:00Z", source: "store", orderId: "o1", msRemaining: 1 };
const PAID = { orderId: "o1", paid: true, hasBoost: true, signedIn: true };

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

beforeEach(() => {
  mocks.boostFn.mockReset();
  mocks.user = { id: "user-1" };
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
});

describe("021 T052 · PIP 09-09 · the client never awards a boost", () => {
  it("a paid Power-Up order with no server grant yet is activating, never active", async () => {
    mocks.boostFn.mockResolvedValue(null);
    const { result } = renderHook(() => usePaidOrderBoostSync(PAID), { wrapper: wrapper() });

    await waitFor(() => expect(mocks.boostFn).toHaveBeenCalled());
    await settle();
    expect(result.current).toEqual({ state: "activating", multiplier: null });
  });

  it("only the server's grant makes it active", async () => {
    mocks.boostFn.mockResolvedValue(BOOST);
    const { result } = renderHook(() => usePaidOrderBoostSync(PAID), { wrapper: wrapper() });

    await waitFor(() => expect(result.current).toEqual({ state: "active", multiplier: 2 }));
  });

  it("a failed read is an error, never activating, delayed or active", async () => {
    mocks.boostFn.mockRejectedValue(new Error("boost read failed"));
    const { result } = renderHook(() => usePaidOrderBoostSync(PAID), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.state).toBe("error"));
    expect(result.current.multiplier).toBeNull();
  });

  it("an order without a boost line, or an unpaid order, is idle and never reads the boost", async () => {
    const withoutBoost = renderHook(() => usePaidOrderBoostSync({ ...PAID, hasBoost: false }), { wrapper: wrapper() });
    const unpaid = renderHook(() => usePaidOrderBoostSync({ ...PAID, paid: false }), { wrapper: wrapper() });
    await settle();

    expect(withoutBoost.result.current.state).toBe("idle");
    expect(unpaid.result.current.state).toBe("idle");
    expect(mocks.boostFn).not.toHaveBeenCalled();
  });

  it("an account switch never shows the previous account's grant", async () => {
    mocks.boostFn.mockResolvedValueOnce(BOOST);
    const { result, rerender } = renderHook(() => usePaidOrderBoostSync(PAID), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.state).toBe("active"));

    mocks.user = { id: "user-2" };
    mocks.boostFn.mockReset();
    mocks.boostFn.mockResolvedValue(null);
    rerender();

    await waitFor(() => expect(mocks.boostFn).toHaveBeenCalledTimes(1));
    await settle();
    expect(result.current).toEqual({ state: "activating", multiplier: null });
  });

  it("signing out clears the previous account's pending marker", () => {
    markBoostPending();
    expect(isBoostPending()).toBe(true);

    mocks.user = null;
    renderHook(() => useMyActiveBoost(), { wrapper: wrapper() });

    expect(isBoostPending()).toBe(false);
  });
});
