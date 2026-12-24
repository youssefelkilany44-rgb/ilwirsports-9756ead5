/**
 * Regression (23 Dec 2026 live check): a signed-out visitor's bag line lives
 * in this browser (localStorage guest bag), not in the server cart. The
 * embedded drawer counted only server cart rows, so it announced "Your bag is
 * empty" right above the guest line — and the line read RM 0.35 for the
 * RM 35.00 ILWIR Obsidian Energy.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  cartQuery: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    error: null as Error | null,
    refetch: vi.fn(),
    isFetching: false,
  },
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: { queryKey?: unknown[] }) =>
      options?.queryKey?.[0] === "cart"
        ? mocks.cartQuery
        : { data: null, isLoading: false, isError: false },
    useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ preloadRoute: async () => undefined }),
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/store", state: {} }),
  useSearch: () => ({}),
  Link: ({ children, ...props }: { children?: React.ReactNode }) =>
    React.createElement("a", props, children),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: null, authConfirmed: true, actorRevision: 1 }),
}));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/SmartImage", () => ({
  SmartImage: (props: Record<string, unknown>) => React.createElement("img", props),
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));

import { Cart } from "@/components/store/Cart";
import { clearGuestBag, writeGuestBag } from "@/lib/guest-bag";

beforeEach(() => {
  clearGuestBag();
});

afterEach(() => {
  cleanup();
  clearGuestBag();
});

describe("guest bag line in the cart drawer", () => {
  it("shows the RM 35.00 guest line and never says the bag is empty beside it", () => {
    writeGuestBag({
      variantId: "11111111-1111-4111-8111-111111111111",
      slug: "ilwir-obsidian-energy",
      qty: 1,
      title: "ILWIR Obsidian Energy",
      priceCents: 3500,
      currency: "MYR",
      imageUrl: null,
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <Cart source="live" mode="real" embedded />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("cart-guest-line")).toBeTruthy();
    expect(screen.queryByTestId("cart-empty")).toBeNull();
    expect(screen.queryByText("Your bag is empty")).toBeNull();
    expect(container.textContent).toContain("ILWIR Obsidian Energy");
    expect(container.textContent).toContain("35.00");
    expect(container.textContent).not.toContain("0.35");
    expect(screen.getByTestId("cart-success")).toBeTruthy();
    // 25 Dec 2026: the guest /cart showed a line price but no subtotal or
    // total anywhere. The summary block now prints both (qty × unit price).
    expect(screen.getByTestId("cart-guest-summary")).toBeTruthy();
    expect(screen.getByTestId("cart-guest-total").textContent).toContain("35.00");
  });
});
