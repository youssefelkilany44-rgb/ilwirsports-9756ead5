/**
 * D-055 (Phase D v5, 2026-10-11, reproduced live in a signed-out Chrome
 * context): /orders told a guest who never signed in "You don't have any
 * orders yet." The page only guarded a *lapsed* session; for a never-signed-in
 * visitor the auth fallback resolved [] and the empty state rendered.
 * A confirmed signed-out visitor must get the sign-in state, and the orders
 * query must not run.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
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
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: "free", isResolved: true }) }));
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

beforeEach(() => {
  vi.clearAllMocks();
  // What the auth fallback produced for a guest before the fix: an empty list.
  mockedQuery.mockReturnValue({ data: [], isLoading: false, isError: false, refetch: vi.fn() } as never);
});
afterEach(() => cleanup());

describe("D-055: /orders for a visitor who never signed in", () => {
  it("shows the sign-in state, not 'no orders yet'", () => {
    auth.value = { user: null, authConfirmed: true };
    render(<OrdersPage />);
    expect(screen.getByTestId("orders-restricted")).toBeTruthy();
    expect(screen.getByTestId("sign-in-state").textContent).toMatch(/sign in to see your orders/i);
    expect(screen.queryByText(/don't have any orders yet/i)).toBeNull();
  });

  it("does not run the orders query for a signed-out visitor", () => {
    auth.value = { user: null, authConfirmed: true };
    render(<OrdersPage />);
    const opts = mockedQuery.mock.calls[0][0] as { enabled?: boolean };
    expect(opts.enabled).toBe(false);
  });

  // NEGATIVE CONTROL: a signed-in user with no orders still sees the real empty state.
  it("still shows the empty state to a signed-in user with no orders", () => {
    auth.value = { user: { id: "u-1" }, authConfirmed: true };
    render(<OrdersPage />);
    expect(screen.queryByTestId("orders-restricted")).toBeNull();
    expect(screen.getByText(/don't have any orders yet/i)).toBeTruthy();
    const opts = mockedQuery.mock.calls[0][0] as { enabled?: boolean };
    expect(opts.enabled).toBe(true);
  });
});
