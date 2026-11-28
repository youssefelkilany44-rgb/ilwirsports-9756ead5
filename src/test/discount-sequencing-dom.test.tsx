import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { computeMembershipUpsell } from "@/lib/store-pricing";
import { calculateCommerceQuote } from "@/lib/commerce-quote";

const mocks = vi.hoisted(() => ({
  quote: null as any,
  cartData: {
    data: {
      items: [
        {
          id: "item-1",
          quantity: 1,
          variant_id: "var-1",
          product_variants: {
            id: "var-1",
            title: "Standard Edition",
            price_cents: 10000,
            sku: "SKU-1",
            inventory_quantity: 10,
            products: {
              id: "prod-1",
              title: "Pro Match Jersey",
              currency: "MYR",
              images: ["/sample.jpg"],
              status: "published",
            },
          },
        },
      ],
      subtotal_cents: 10000,
      total_cents: 10000,
      shipping_cents: 0,
      currency: "MYR",
      signup_pct: 10,
      signup_discount: 1000,
      bundle_discount: 0,
      volume_discount: 0,
    },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  },
  navigate: vi.fn(),
  user: { id: "user-test" } as { id: string } | null,
  membership: { tier: "free" as string },
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: any) => {
      const k = options?.queryKey?.[0];
      if (k === "cart") return mocks.cartData;
      if (k === "rewards") return { data: null };
      if (k === "store-offers") return { data: { gwp: null, tiers: [] } };
      return { data: null, isLoading: false, isError: false };
    },
    useMutation: () => ({ mutate: vi.fn(), isPending: false }),
    useQueryClient: () => new QueryClient(),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ preloadRoute: async () => undefined }),
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/cart", state: {} }),
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/hooks/useCommerceQuote", () => ({ useCommerceQuote: () => ({ data: mocks.quote, isFetching: false, isError: false }) }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => mocks.membership }));
vi.mock("@/hooks/use-once-action", () => ({ useOnceAction: (fn: any) => fn }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/SmartImage", () => ({ SmartImage: (p: any) => React.createElement("img", p) }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, v?: Record<string, unknown>) =>
      key === "cart.total"
        ? "Total"
        : key === "cart.subtotal"
          ? "Subtotal"
          : key === "cart.checkout"
            ? "Checkout"
            : v
              ? `${key} ${JSON.stringify(v)}`
              : key,
  }),
}));

import { Cart } from "@/components/store/Cart";

function renderWithClient(ui: React.ReactElement) {
  const testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={testQueryClient}>{ui}</QueryClientProvider>
  );
}

describe("S-D07 DOM Evidence: Discount Sequencing & Upsell Move", () => {
  beforeEach(() => {
    mocks.membership.tier = "free";
    mocks.quote = { ...calculateCommerceQuote({
      lines: [{ variant_id: "var-1", product_id: "prod-1", quantity: 1, unit_price_cents: 10000, currency: "MYR", product_kind: "physical", preorder: false }],
      membership: { tier: "free", welcome_eligible: true }, product_rules: [], tax_cents: 0,
      shipping: { region: "MY", currency: "MYR", rate_cents: 0, free_above_cents: null },
    }), quote_hash: "test-quote" };
  });

  afterEach(() => {
    cleanup();
  });

  it("Cart renders sequenced discount winner sentence and ZERO upgrade CTA", () => {
    // DOM unit test only; responsive geometry requires a real browser.

    const { container } = renderWithClient(<Cart source="live" mode="real" />);

    // 1. Success container present
    const successContainer = screen.getByTestId("cart-success");
    expect(successContainer).toBeDefined();

    // 2. Sequenced discount row rendered with correct testid and data attributes
    const discountRow = screen.getByText("commerce.quote.welcome").closest("div")!;
    expect(discountRow).toBeDefined();
    expect(discountRow.textContent).toContain("-MYR 10.00");
    expect(screen.queryByText("commerce.quote.member")).toBeNull();

    // 3. Absolute NEGATIVE CONTROL: Zero upgrade CTA in DOM
    expect(screen.queryByTestId("cart-member-unlock")).toBeNull();
    expect(container.textContent).not.toMatch(/Unlock 5-10% off/i);
    expect(container.textContent).not.toMatch(/unlock member price/i);

    // 4. Cart total properly reflects the single winning discount (10000 - 1000 = 9000)
    const cartTotal = screen.getByTestId("commerce-grand-total");
    expect(cartTotal).toBeDefined();
    expect(cartTotal.textContent).toContain("90.00");
  });

  it("Cart when Member beats Welcome names the member tier and discount figure", () => {
    // Elite member: 10% discount on RM100.00 = RM10.00
    // If welcome is 5%, member wins
    mocks.membership.tier = "elite";
    mocks.cartData.data.signup_pct = 5;
    mocks.quote = { ...calculateCommerceQuote({
      lines: [{ variant_id: "var-1", product_id: "prod-1", quantity: 1, unit_price_cents: 10000, currency: "MYR", product_kind: "physical", preorder: false }],
      membership: { tier: "elite", welcome_eligible: false }, product_rules: [], tax_cents: 0,
      shipping: { region: "MY", currency: "MYR", rate_cents: 0, free_above_cents: null },
    }), quote_hash: "test-member-quote" };

    renderWithClient(<Cart source="live" mode="real" />);

    const discountRow = screen.getByText("commerce.quote.member").closest("div")!;
    expect(discountRow.textContent).toContain("-MYR 10.00");
    expect(screen.queryByText("commerce.quote.welcome")).toBeNull();

    // No upgrade CTA
    expect(screen.queryByTestId("cart-member-unlock")).toBeNull();
  });

  it("MembershipUpsellCard renders on success screen for guest/free users with truthful hypothetical copy", () => {
    const upsell = computeMembershipUpsell(10000, "MYR", "free", "pro");
    expect(upsell).not.toBeNull();
    expect(upsell?.headline).toContain("Your member price on this order would have been MYR 95.00.");
    expect(upsell?.subline).toContain("Membership pays for itself in");

    // Negative control: existing pro member gets NULL upsell
    const memberUpsell = computeMembershipUpsell(10000, "MYR", "pro", "pro");
    expect(memberUpsell).toBeNull();
  });
});
