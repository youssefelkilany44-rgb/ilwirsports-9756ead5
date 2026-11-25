import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  order: {} as any,
  navigate: vi.fn(),
  downloads: vi.fn(),
  receipt: vi.fn(),
  reward: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: any) => ({ ...options, useSearch: () => ({
    order_id: "a099bd6d-0000-4000-8000-000000000001", token: "11111111-2222-4333-8444-555555555555",
  }) }),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: any) => fn }));
vi.mock("@/lib/guest-checkout.functions", () => ({ getOrderByToken: mocks.receipt, resendGuestSignInLink: vi.fn() }));
vi.mock("@/lib/store/library.functions", () => ({ listGuestOrderDownloads: mocks.downloads }));
vi.mock("@/lib/payment-debug.functions", () => ({ getOrderReceiptStatus: vi.fn() }));
vi.mock("@/lib/store/free-reward-customer.functions", () => ({
  getMyClaimRewardStatus: mocks.reward,
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: { getState: () => ({ user: null, authConfirmed: true, actorRevision: 0 }) },
}));
vi.mock("@/lib/commerce-events.functions", () => ({ claimPurchaseEmission: vi.fn() }));
vi.mock("@/lib/commerce-events", () => ({ trackPurchase: vi.fn() }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: null, isResolved: true }) }));
vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => null }));
vi.mock("@/components/store/DigitalDeliveryCard", () => ({
  DigitalDeliveryCard: ({ isPaid, status }: { isPaid: boolean; status: string }) => (
    <div data-testid="digital-delivery" data-paid={String(isPaid)} data-status={status} />
  ),
}));
vi.mock("@/components/store/PostPurchaseSuggestions", () => ({ PostPurchaseSuggestionsRail: () => null, pickPostPurchaseSuggestions: () => [] }));
vi.mock("@/lib/store.functions", () => ({ listProducts: async () => [] }));
vi.mock("@/components/store/BoostBanner", () => ({ usePaidOrderBoostSync: () => ({ state: "idle", multiplier: null }) }));
vi.mock("@/components/ui/ilwir", () => ({
  CompletionScene: ({ children, subtitle }: any) => <div><p data-testid="subtitle">{subtitle}</p>{children}</div>,
  PremiumButton: ({ children, variant, ...props }: any) => <button {...props}>{children}</button>,
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, authConfirmed: true }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { Route } from "@/routes/checkout.success";
const Page = (Route as any).component;
let client: QueryClient;
const download = { product_kind: "power_up", delivery_method: "download" };
const physical = { product_kind: "physical", delivery_method: "shipping" };
beforeEach(() => {
  mocks.order = { id: "a099bd6d-0000-4000-8000-000000000001", status: "paid", payment_mode: "free",
    total_cents: 0, currency: "MYR", accountLinked: false, commerce_quote: null,
    fulfilment_lines: [download], order_items: [] };
  mocks.navigate.mockReset();
  mocks.reward.mockReset().mockResolvedValue({ status: "none", amount_cents: 0 });
  mocks.receipt.mockReset().mockImplementation(async () => mocks.order);
  mocks.downloads.mockReset().mockResolvedValue({ items: [{ entitlementId: "entitlement", title: "Fixture PDF", downloadsLeft: 2 }] });
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(() => { cleanup(); client.clear(); });
async function mountLoaded() {
  render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByTestId("subtitle").textContent).not.toContain("Loading your receipt"));
}
async function mount() {
  await mountLoaded();
  const confirmation = mocks.order.payment_mode === "free" ? "No payment required" : "Payment confirmed";
  await waitFor(() => expect(screen.getByTestId("subtitle").textContent).toContain(confirmation));
}

describe("mounted guest receipt account-linked delivery", () => {
  it("linked paid download says sign in for the library, routes there via login, and never lists guest files", async () => {
    mocks.order.accountLinked = true;
    mocks.order.payment_mode = "live";
    mocks.order.total_cents = 2500;
    await mount();
    const text = screen.getByTestId("subtitle").textContent ?? "";
    expect(text).toMatch(/sign in.*library/i);
    expect(text).not.toMatch(/files are listed on this receipt/i);
    expect(mocks.downloads).not.toHaveBeenCalled();
    expect(screen.queryByTestId("guest-downloads")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /sign in.*library/i }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/login", search: { redirect: "/library" } });
  });

  it("unlinked free download lists inline files without claiming an account or routing to a library", async () => {
    await mount();
    expect(screen.getByTestId("subtitle").textContent).toMatch(/files are listed on this receipt/i);
    expect(await screen.findByTestId("guest-downloads")).toBeTruthy();
    expect(mocks.downloads).toHaveBeenCalledWith({ data: {
      order_id: mocks.order.id, token: "11111111-2222-4333-8444-555555555555",
    } });
    expect(screen.getByRole("link", { name: "Download" }).getAttribute("href"))
      .toBe("/api/store/download/entitlement?token=11111111-2222-4333-8444-555555555555");
    expect(screen.queryByRole("button", { name: /sign in.*library/i })).toBeNull();
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.reward).not.toHaveBeenCalled();
  });

  it("physical guest does not promise files or execute guest download reads", async () => {
    mocks.order.fulfilment_lines = [physical];
    await mount();
    expect(screen.getByTestId("subtitle").textContent).toMatch(/on its way/i);
    expect(mocks.downloads).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /sign in.*library/i })).toBeNull();
  });

  it("mixed linked order retains parcel truth but offers only the account library route", async () => {
    mocks.order.accountLinked = true; mocks.order.fulfilment_lines = [physical, download];
    await mount();
    expect(screen.getByTestId("subtitle").textContent).toMatch(/on its way/i);
    expect(screen.getByTestId("subtitle").textContent).toMatch(/sign in.*library/i);
    expect(mocks.downloads).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /sign in.*library/i }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/login", search: { redirect: "/library" } });
  });

  it.each(["paid", "packed", "shipped", "delivered"])(
    "keeps digital access available when a guest order is %s",
    async (status) => {
      mocks.order.status = status;
      await mount();

      expect(screen.getByTestId("subtitle").textContent).toContain("No payment required");
      expect(screen.getByTestId("digital-delivery").getAttribute("data-paid")).toBe("true");
      expect(mocks.downloads).toHaveBeenCalled();
    },
  );

  it.each([
    ["cancelled", "succeeded"],
    ["refunded", "succeeded"],
    ["packed", "refunded"],
  ])("never presents paid digital access for order=%s payment=%s", async (orderStatus, paymentStatus) => {
    mocks.order.status = orderStatus;
    mocks.order.payment_status = paymentStatus;
    await mountLoaded();

    expect(screen.getByTestId("subtitle").textContent).not.toContain("Payment confirmed");
    expect(screen.getByTestId("digital-delivery").getAttribute("data-paid")).toBe("false");
    expect(mocks.downloads).not.toHaveBeenCalled();
  });
});
