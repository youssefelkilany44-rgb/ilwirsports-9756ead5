import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  cartData: { data: null as any, isLoading: false, isError: false, error: null as Error | null, refetch: vi.fn(), isFetching: false },
  navigate: vi.fn(),
  user: { id: "user-test" } as { id: string } | null,
  membership: { tier: "pro" as string },
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: any) => {
      const k = options?.queryKey?.[0];
      if (k === "cart") return mocks.cartData;
      if (k === "rewards") return { data: { rewards: [{ unlocked: true, expired: false, percent: 15, code: "ILWIR15" }], level: 9 } };
      if (k === "store-offers") return { data: { gwp: { id: "g1", active: true, title: "Barakah", reward_type: "barakah", threshold_cents: 30000, currency: "MYR", gift_product_id: null, gift_variant_id: null, barakah_amount_cents: 5000, copy_progress: null, copy_unlocked: null }, tiers: [{ id: "t1", product_id: null, min_qty: 3, discount_pct: 10, active: true }] } };
      return { data: null, isLoading: false, isError: false };
    },
    useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => mocks.membership }));
vi.mock("@/hooks/use-once-action", () => ({ useOnceAction: (fn: any) => fn }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/SmartImage", () => ({ SmartImage: (p: any) => React.createElement("img", p) }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ t: (key: string, v?: Record<string, unknown>) => (v ? `${key} ${JSON.stringify(v)}` : key) }),
}));

import { Cart } from "@/components/store/Cart";

function realItem(i: number) {
  return {
    id: `ci-${i}`,
    quantity: 1,
    unit_price_cents: 7900,
    line_cents: 7900,
    product: { title: "Signal Jersey", image_url: "https://x/y.jpg", currency: "MYR", id: "prod-1", kind: "physical" as const },
    variant: { size: "XS", color: null, package_title: "The Signal Jersey" },
  };
}

afterEach(() => cleanup());

describe("Cart populated crash probe", () => {
  it("renders a 12-item live cart without throwing", () => {
    mocks.cartData = {
      data: {
        items: Array.from({ length: 12 }, (_, i) => realItem(i)),
        subtotal_cents: 94800,
        shipping_cents: 0,
        total_cents: 94800,
        currency: "MYR",
        free_above_cents: 25000,
        bundle_discount: 0,
        signup_discount: 0,
        signup_pct: 0,
      },
      isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false,
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><Cart source="live" mode="real" /></QueryClientProvider>);
    expect(screen.queryByTestId("cart-empty")).toBeNull();
  });
});
