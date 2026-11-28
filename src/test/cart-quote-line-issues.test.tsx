import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { parseQuoteLineIssues } from "@/hooks/useCommerceQuote";

const PRINTED = "11111111-1111-1111-1111-111111111111";
const PLAIN = "55555555-5555-5555-5555-555555555555";

const mocks = vi.hoisted(() => ({
  cart: null as any,
  quote: null as any,
  navigate: vi.fn(),
  mutate: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
    useQuery: (options: any) => {
      const k = options?.queryKey?.[0];
      if (k === "cart") return mocks.cart;
      if (k === "commerce-quote") return mocks.quote;
      return { data: null, isLoading: false, isError: false };
    },
    useMutation: () => ({ mutate: mocks.mutate, isPending: false }),
  };
});
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/cart", state: {} }),
  useRouter: () => ({ history: { back: vi.fn() }, preloadRoute: async () => undefined }),
  useCanGoBack: () => false,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/hooks/use-once-action", () => ({ useOnceAction: (fn: any) => fn }));
vi.mock("@/lib/commerce-events", () => ({ trackRemoveFromCart: vi.fn(), trackViewCart: vi.fn() }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ t: (key: string, v?: Record<string, unknown>) => (v ? `${key} ${JSON.stringify(v)}` : key) }),
}));

import { Cart } from "@/components/store/Cart";

function row(id: string, variantId: string, slug: string, title: string, snapshot: unknown = null) {
  return {
    id, quantity: 1, variant_id: variantId, customer_input_snapshot: snapshot,
    product_variants: { id: variantId, size: "L", color: null, price_cents: 7900, stock: 5,
      products: { id: `p-${slug}`, slug, title, price_cents: 7900, currency: "MYR", product_kind: "physical", product_images: [] } },
  };
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("parseQuoteLineIssues", () => {
  it("reads one or several structured line codes and ignores generic errors", () => {
    expect(parseQuoteLineIssues(new Error(`QUOTE_LINE_NEEDS_CONFIGURATION:${PRINTED};QUOTE_LINE_CONFIG_STALE:${PLAIN}`)))
      .toEqual([{ code: "QUOTE_LINE_NEEDS_CONFIGURATION", variantId: PRINTED }, { code: "QUOTE_LINE_CONFIG_STALE", variantId: PLAIN }]);
    expect(parseQuoteLineIssues(new Error("QUOTE_READ_FAILED:variants"))).toEqual([]);
    expect(parseQuoteLineIssues(null)).toEqual([]);
  });
});

describe("Cart quote line issues", () => {
  it("pins the printing fix to the affected line with Choose printing + Remove, and keeps checkout disabled", () => {
    mocks.cart = { data: { items: [row("ci-plain", PLAIN, "socks", "Grip Socks"), row("ci-jersey", PRINTED, "ilwir-obsidian-energy", "Obsidian Jersey")] },
      isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false };
    mocks.quote = { data: undefined, isError: true, isFetching: false, refetch: vi.fn(),
      error: new Error(`QUOTE_LINE_NEEDS_CONFIGURATION:${PRINTED}`) };
    render(<Cart source="live" mode="real" />);

    const lines = screen.getAllByTestId("cart-line-needs-printing");
    expect(lines).toHaveLength(1);
    const line = lines[0];
    expect(within(line).getByText("Obsidian Jersey")).toBeTruthy();
    expect(within(line).getByText("commerce.lineIssue.needsPrinting")).toBeTruthy();
    expect(screen.getByTestId("cart-line-issues-summary").textContent).toBe('commerce.lineIssue.summary {"count":1}');
    expect(screen.queryByText("commerce.quote.error")).toBeNull();

    fireEvent.click(within(line).getByText("commerce.lineIssue.choosePrinting"));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/product/$slug", params: { slug: "ilwir-obsidian-energy" } });
    fireEvent.click(within(line).getByText("commerce.lineIssue.remove"));
    expect(mocks.mutate).toHaveBeenCalledWith({ id: "ci-jersey", quantity: 0 });

    expect((screen.getByText("cart.checkout").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the generic price error for unrelated quote failures", () => {
    mocks.cart = { data: { items: [row("ci-plain", PLAIN, "socks", "Grip Socks")] },
      isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false };
    mocks.quote = { data: undefined, isError: true, isFetching: false, refetch: vi.fn(), error: new Error("QUOTE_READ_FAILED:variants") };
    render(<Cart source="live" mode="real" />);
    expect(screen.queryByTestId("cart-line-needs-printing")).toBeNull();
    expect(screen.getByText("commerce.quote.error")).toBeTruthy();
  });
});
