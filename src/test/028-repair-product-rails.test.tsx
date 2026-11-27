import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const h = vi.hoisted(() => ({
  resolve: vi.fn(), callbacks: {} as Record<string, () => void>, product: null as any,
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => typeof fn === "function" ? fn : vi.fn(async () => null),
  createMiddleware: () => ({ server: () => ({}), validator: () => ({ server: () => ({}) }) }),
  createServerFn: () => {
    const chain: any = { middleware: () => chain, inputValidator: () => chain, validator: () => chain, handler: () => vi.fn() };
    return chain;
  },
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, ...props }: any) => <a {...props}>{children}</a>, useNavigate: () => vi.fn() }));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (_name: string, setup: (channel: any) => void) => {
    const channel: any = { on: (_type: string, filter: any, cb: () => void) => { h.callbacks[filter.table] = cb; return channel; } };
    setup(channel);
    return () => {};
  },
}));
vi.mock("@/lib/payment-methods.functions", () => ({
  getResolvedCheckoutRails: h.resolve,
  getPublicPaymentMethods: vi.fn(async () => ({
    hitpayEnabled: true, hitpayReady: true, whatsappEnabled: true, whatsappReady: true,
    duitnowEnabled: true, duitnowReady: true, whatsappNumber: "+60123456789",
    domainRules: { store: { hitpay: true, whatsapp: true, duitnow: true } },
    allowed_for_domain: ["hitpay", "whatsapp", "duitnow"],
  })),
}));
vi.mock("@/components/store/useStorefrontData", () => ({ useStorefrontProduct: () => ({
  data: h.product, isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false,
}) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "user-1" }, authConfirmed: true, actorRevision: 0 }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key, locale: "en", dir: "ltr" }) }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/commerce-events", () => ({ trackViewItem: vi.fn() }));
vi.mock("@/lib/share-analytics", () => ({ trackShareEvent: vi.fn() }));
vi.mock("@/lib/store.functions", () => ({ toggleWishlist: vi.fn(), saveGuestWishlist: vi.fn(), getFoundingPlayerCampaignStatus: vi.fn(async () => ({ active: false })) }));
vi.mock("@/lib/store-settings.functions", () => ({ getStoreWhatsappNumber: vi.fn(async () => ({ whatsapp_number: "+60123456789" })) }));
vi.mock("@/lib/store-extras.functions", () => ({ getProductExtras: vi.fn(async () => ({})) }));
vi.mock("@/lib/store-bundles.functions", () => ({ getBundleForProduct: vi.fn(async () => null), addBundleToCart: vi.fn() }));
vi.mock("@/lib/store-offers.functions", () => ({ getVolumeTiersForProduct: vi.fn(async () => []) }));
vi.mock("@/lib/store-reviews.functions", () => ({ submitProductReview: vi.fn() }));
vi.mock("@/lib/commerce-quote.functions", () => ({ getCommerceQuote: vi.fn(async () => null), getGuestCommerceQuote: vi.fn(async () => null) }));
vi.mock("@/lib/store-preview.functions", () => ({ getPreviewCommerceQuote: vi.fn(async () => null) }));
vi.mock("@/hooks/use-motion-preference", () => ({ useMotionPreference: () => ({ reduced: true }) }));
vi.mock("@/components/store/ProductSpinViewer", () => ({ ProductSpinViewer: () => null }));
vi.mock("@/components/store/ProductVideo", () => ({ ProductVideo: () => null }));
vi.mock("@/components/store/TrustRow", () => ({ TrustRow: () => null }));
vi.mock("@/components/membership/MemberPrice", () => ({ MemberPrice: () => null }));
vi.mock("@/components/membership/EarlyAccessGate", () => ({ EarlyAccessGate: ({ children }: any) => <>{children}</> }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/store-badges", () => ({ BADGE_CLASS: {}, BADGE_LABEL: {}, LOW_STOCK_THRESHOLD: 10, badgeLabel: (x: string) => x, topBadge: () => null }));
vi.mock("@/lib/store-badge-settings", () => ({ filterEnabledBadges: (x: unknown) => x, useBadgeDebug: () => false, useBadgeSettings: () => ({ limited: true }) }));
vi.mock("@/components/store/useAddToCartFlow", () => ({ useAddToCartFlow: () => ({ addVariant: vi.fn(), isPending: false, error: null }) }));

import { ProductDetail } from "@/components/store/ProductDetail";

beforeEach(() => {
  h.callbacks = {};
  h.resolve.mockReset().mockResolvedValue({ rails: ["hitpay"], limited_by: [], free: false });
  h.product = { product: { id: PRODUCT, slug: "training-shirt", title: "Training shirt", price_cents: 3000,
    currency: "MYR", product_kind: "physical", product_images: [{ url: "/shirt.jpg", position: 0 }],
    product_variants: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", size: "M", stock: 5 }], description: "Training shirt." }, reviews: [] };
});
afterEach(cleanup);
function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ProductDetail slug="training-shirt" source="live" mode="real" /></QueryClientProvider>);
}

describe("product payment rails", () => {
  it("renders only the product-specific server intersection", async () => {
    show();
    const chips = await screen.findAllByTestId("pdp-payment-chips");
    expect(chips).toHaveLength(2); // mobile and desktop use the identical verified rails
    await waitFor(() => chips.forEach((chip) => expect(chip).toHaveTextContent(/hitpay/i)));
    chips.forEach((chip) => expect(chip).not.toHaveTextContent(/whatsapp|duitnow/i));
    expect(h.resolve).toHaveBeenCalledWith({ data: { domain: "store", items: [{ product_id: PRODUCT, quantity: 1 }] } });
  });

  it("does not present paid rails while the product result is loading or has failed", async () => {
    h.resolve.mockImplementation(() => new Promise(() => {}));
    const view = show();
    await waitFor(() => expect(h.resolve).toHaveBeenCalled());
    expect(screen.queryByText(/hitpay \(card\/fpx\)|whatsapp order|duitnow qr/i)).toBeNull();
    view.unmount();
    h.resolve.mockReset().mockRejectedValue(new Error("rails unavailable"));
    show();
    expect(await screen.findAllByText(/payment status could not be verified/i)).toHaveLength(2);
    expect(screen.queryByText(/hitpay \(card\/fpx\)|whatsapp order|duitnow qr/i)).toBeNull();
    h.resolve.mockResolvedValue({ rails: ["hitpay"], limited_by: [], free: false });
    fireEvent.click(screen.getAllByRole("button", { name: /retry payment options/i })[0]);
    const chips = await screen.findAllByTestId("pdp-payment-chips");
    expect(chips).toHaveLength(2);
    chips.forEach((chip) => expect(chip).toHaveTextContent(/hitpay/i));
  });

  it("reports unavailable when the server returns no enabled rails", async () => {
    h.resolve.mockResolvedValue({ rails: [], limited_by: [], free: false });
    show();
    expect(await screen.findAllByText(/no payment methods are selected/i)).toHaveLength(2);
    expect(screen.queryByTestId("pdp-payment-chips")).toBeNull();
  });

  it("updates the product-specific chips after a realtime product event", async () => {
    show();
    await waitFor(() => {
      const chips = screen.getAllByTestId("pdp-payment-chips");
      expect(chips).toHaveLength(2);
      chips.forEach((chip) => expect(chip).toHaveTextContent(/hitpay/i));
    });
    h.resolve.mockResolvedValue({ rails: ["whatsapp"], limited_by: [], free: false });
    expect(h.callbacks.products).toBeTypeOf("function");
    act(() => h.callbacks.products());
    await waitFor(() => {
      const chips = screen.getAllByTestId("pdp-payment-chips");
      expect(chips).toHaveLength(2);
      chips.forEach((chip) => {
        expect(chip).toHaveTextContent(/whatsapp/i);
        expect(chip).not.toHaveTextContent(/hitpay/i);
      });
    });
  });

  it("does not poll disconnected rails and reconciles immediately on reconnect", async () => {
    vi.useFakeTimers();
    try {
      show();
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      expect(h.resolve).toHaveBeenCalledTimes(1);
      h.resolve.mockResolvedValue({ rails: ["whatsapp"], limited_by: [], free: false });
      await act(async () => { await vi.advanceTimersByTimeAsync(45_100); });
      expect(h.resolve).toHaveBeenCalledTimes(1);
      await act(async () => { window.dispatchEvent(new Event("online")); await vi.advanceTimersByTimeAsync(100); });
      expect(h.resolve.mock.calls.length).toBeGreaterThanOrEqual(2);
      const chips = screen.getAllByTestId("pdp-payment-chips");
      expect(chips).toHaveLength(2);
      chips.forEach((chip) => expect(chip).toHaveTextContent(/whatsapp/i));
    } finally { vi.useRealTimers(); }
  });
});
