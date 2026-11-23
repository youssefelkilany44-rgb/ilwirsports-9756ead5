/**
 * Phase D v5 run 4 (2026-10-12, live, owner's signed-in Chrome):
 *  - /orders said "You don't have any orders yet." for an account with 10+
 *    orders: before auth confirmed, the query is disabled, a disabled query
 *    reports isLoading=false with data undefined, and the page treated
 *    "no answer yet" as "no orders".
 *  - "You have saved MYR 24.15 with your Pro membership" was summed over
 *    ABANDONED orders that were never paid.
 * (Harness copied from D-055:)
 * D-055 (Phase D v5, 2026-10-11, reproduced live in a signed-out Chrome
 * context): /orders told a guest who never signed in "You don't have any
 * orders yet." The page only guarded a *lapsed* session; for a never-signed-in
 * visitor the auth fallback resolved [] and the empty state rendered.
 * A confirmed signed-out visitor must get the sign-in state, and the orders
 * query must not run.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import React from "react";

const auth = vi.hoisted(() => ({ value: { user: null as null | { id: string }, authConfirmed: true } }));

vi.mock("@/lib/orders.functions", () => ({ getMyOrders: vi.fn() }));
// Phase E Task 2: /orders now also reads the store WhatsApp number so the
// order card can offer "Inquire on WhatsApp". It is a server fn, so it has
// to be mocked here for the same reason getMyOrders is — importing it for
// real drags createMiddleware into happy-dom.
vi.mock("@/lib/store-settings.functions", () => ({ getStoreWhatsappNumber: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useQuery: vi.fn() };
});
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => opts,
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-virtual", () => ({
  useWindowVirtualizer: () => ({ getVirtualItems: () => [], getTotalSize: () => 0, options: { scrollMargin: 0 } }),
}));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth.value }));
vi.mock("@/lib/query-client", () => ({ withAuthFallbackArray: (fn: any) => fn }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: "pro", isResolved: true }) }));
vi.mock("@/components/AuthLapseEmpty", () => ({
  AuthLapseEmpty: ({ description }: { description?: string }) => (
    <div data-testid="sign-in-state">{description ?? "Your session expired."}</div>
  ),
}));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => <button type="button">Back</button> }));
vi.mock("@/components/orders/OrderListSkeleton", () => ({ OrderListSkeleton: () => <div>loading</div> }));
vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));
vi.mock("@/components/orders/OrderTimeline", () => ({ OrderTimeline: () => null }));
vi.mock("@/components/staff/StaffOrderChip", () => ({ StaffOrderChip: () => null }));

import { useQuery } from "@tanstack/react-query";
import { Route } from "@/routes/orders";
import { LocaleStoreProvider } from "@/lib/i18n";

// C2-02 harness fix (pre-existing red at HEAD): the page needs the locale provider
// the app mounts at the root (commit 0bf2fa9e0 made its absence a hard failure).
const OrdersPageBody = (Route as unknown as { component: React.FC }).component;
const OrdersPage: React.FC = () =>
  <LocaleStoreProvider initial="en"><OrdersPageBody /></LocaleStoreProvider>;
const mockedQuery = vi.mocked(useQuery);

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("/orders never claims 'no orders' without an answer", () => {
  it("auth not confirmed yet (query disabled, no data): loading, not empty", () => {
    auth.value = { user: null, authConfirmed: false };
    mockedQuery.mockReturnValue({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() } as never);
    render(<OrdersPage />);
    expect(screen.queryByText(/don't have any orders yet/i)).toBeNull();
    expect(screen.getByText("loading")).toBeTruthy();
  });

  it("auth never confirms (client unreachable): after a grace period, a retry, not an endless skeleton", async () => {
    vi.useFakeTimers();
    try {
      auth.value = { user: null, authConfirmed: false };
      mockedQuery.mockReturnValue({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() } as never);
      render(<OrdersPage />);
      expect(screen.getByText("loading")).toBeTruthy();
      await act(async () => { vi.advanceTimersByTime(9000); });
      expect(screen.getByTestId("orders-auth-unconfirmed")).toBeTruthy();
      expect(screen.queryByText(/don't have any orders yet/i)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("NEGATIVE CONTROL: a signed-in answer of [] is the real empty state", () => {
    auth.value = { user: { id: "u-1" }, authConfirmed: true };
    mockedQuery.mockReturnValue({ data: [], isLoading: false, isError: false, refetch: vi.fn() } as never);
    render(<OrdersPage />);
    expect(screen.getByText(/don't have any orders yet/i)).toBeTruthy();
  });
});

describe("membership savings count only paid orders", () => {
  it("abandoned/cancelled/pending orders add nothing to 'You have saved'", async () => {
    const { computeCumulativeOrderSavings } = await import("@/lib/store-pricing");
    const out = computeCumulativeOrderSavings(
      [
        { status: "abandoned", total_cents: 7110, member_discount_cents: 395, currency: "MYR" },
        { status: "cancelled", total_cents: 7110, member_discount_cents: 395, currency: "MYR" },
        { status: "pending", total_cents: 7110, member_discount_cents: 395, currency: "MYR" },
        { status: "refund_requested", total_cents: 7110, member_discount_cents: 395, currency: "MYR" },
        { status: "shipped", payment_mode: "live", total_cents: 7110, member_discount_cents: 395, currency: "MYR" },
      ] as never,
      "pro",
    );
    expect(out!.totalSavedCents).toBe(395);
    expect(out!.orderCount).toBe(1);
  });

  it("no paid order at all: no savings banner", async () => {
    const { computeCumulativeOrderSavings } = await import("@/lib/store-pricing");
    expect(
      computeCumulativeOrderSavings([{ status: "abandoned", total_cents: 810, member_discount_cents: 45, currency: "MYR" }] as never, "pro"),
    ).toBeNull();
  });
});
