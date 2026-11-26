import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const h = vi.hoisted(() => ({
  resolveRails: vi.fn(),
  resolvePublicRails: vi.fn(),
  claim: vi.fn(),
  openChat: vi.fn(),
  navigate: vi.fn(),
  createOrder: vi.fn(),
  startHitpay: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn(), info: vi.fn() },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => <a href={to} {...props}>{children}</a>,
  useNavigate: () => h.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "payer", email: "payer@example.test" } }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/cart.functions", () => ({ getCart: async () => ({
  items: [{ variant_id: VARIANT, quantity: 2, product_variants: { price_cents: 1500, products: { title: "Training item" } } }],
  subtotal: 3000, shipping: 0, currency: "MYR", all_digital: true,
}) }));
vi.mock("@/lib/orders.functions", () => ({
  createOrderFromCart: h.createOrder,
  submitWhatsAppOrderClaim: h.claim,
  startHitpayCheckout: h.startHitpay, submitStoreDuitNowProof: vi.fn(), getReceiptUploadUrl: vi.fn(),
  getDuitnowQrPublicUrl: vi.fn(async () => null), validateRewardCode: vi.fn(),
}));
vi.mock("@/lib/payment-methods.functions", () => ({ getOrderCheckoutRails: h.resolveRails, getResolvedCheckoutRails: h.resolvePublicRails }));
vi.mock("@/lib/use-realtime-payment-methods", () => ({
  useRealtimePaymentMethods: () => ({
    hitpayEnabled: true, hitpayReady: true, whatsappEnabled: true, whatsappReady: true,
    duitnowEnabled: true, duitnowReady: true, whatsappNumber: "+60123456789", refetch: vi.fn(),
  }),
  railAllowed: () => true,
}));
vi.mock("@/lib/external-open", () => ({ openWhatsAppChat: h.openChat, openWhatsAppShare: vi.fn() }));
vi.mock("@/lib/flex-order-state.functions", () => ({ markFlexOrderState: vi.fn() }));
vi.mock("@/lib/duitnow-ocr.functions", () => ({ analyzeDuitNowReceipt: vi.fn() }));
vi.mock("@/lib/store-preview.functions", () => ({ getPreviewCart: vi.fn(), createPreviewCheckout: vi.fn(), simulatePreviewPayment: vi.fn() }));
vi.mock("@/components/payments/HitPayEmbed", () => ({ HitPayEmbed: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => null }));
vi.mock("@/hooks/useCommerceQuote", () => ({
  useCommerceQuote: () => ({ data: { shipping_region: null, quote_hash: "quote-hash", grand_total_cents: 3000 }, isFetching: false, isError: false }),
  parseQuoteLineIssues: () => [],
}));
vi.mock("@/lib/commerce-events", () => ({ trackBeginCheckout: vi.fn(), trackAddShippingInfo: vi.fn(), trackAddPaymentInfo: vi.fn() }));

import { Checkout } from "@/components/store/Checkout";

beforeEach(() => {
  vi.clearAllMocks();
  h.createOrder.mockResolvedValue({
    id: ORDER, total_cents: 3000, currency: "MYR",
    // This is the actual createQuotedOrder result shape: no order_items join.
    commerce_quote: { grand_total_cents: 3000, lines: [{ variant_id: VARIANT, quantity: 2 }] },
  });
  h.resolveRails.mockResolvedValue({ rails: ["whatsapp"], limited_by: [], free: false });
  h.claim.mockResolvedValue({ ok: true, payment_id: "payment", whatsapp_number: "+60123456789", created: true });
  h.startHitpay.mockResolvedValue({ url: "https://example.invalid/pay", payment_request_id: "request", order_id: ORDER, mode: "sandbox" });
  h.openChat.mockReturnValue({ ok: true, method: "window_open" });
});
afterEach(cleanup);

async function enterPaymentStep() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><Checkout source="live" mode="real" /></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("checkout.fullName"), { target: { value: "Test Customer" } });
  fireEvent.change(screen.getByLabelText("checkout.phone"), { target: { value: "0123456789" } });
  fireEvent.click(screen.getByRole("button", { name: "checkout.continue" }));
  await waitFor(() => expect(h.createOrder).toHaveBeenCalledTimes(1));
  return queryClient;
}

describe("checkout WhatsApp and persisted quote rails", () => {
  it("resolves the saved order on the server; a disabled rail never becomes a tile", async () => {
    h.resolveRails.mockResolvedValue({ rails: ["hitpay"], limited_by: [], free: false });
    await enterPaymentStep();
    await waitFor(() => expect(h.resolveRails).toHaveBeenCalled());
    expect(h.resolveRails).toHaveBeenCalledWith({ data: { order_id: ORDER } });
    expect(h.resolvePublicRails).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /continue on whatsapp/i })).toBeNull();
  });

  it("passes the guest capability to the order-specific resolver when present", async () => {
    h.createOrder.mockResolvedValue({ id: ORDER, guest_token: GUEST, total_cents: 3000, currency: "MYR",
      commerce_quote: { grand_total_cents: 3000, lines: [{ variant_id: VARIANT, quantity: 2 }] } });
    await enterPaymentStep();
    await waitFor(() => expect(h.resolveRails).toHaveBeenCalledWith({ data: { order_id: ORDER, guest_token: GUEST } }));
    expect(h.resolvePublicRails).not.toHaveBeenCalled();
  });

  it("never opens a chat or reports success when the claim is refused", async () => {
    h.claim.mockRejectedValue(new Error("claim unavailable"));
    await enterPaymentStep();
    fireEvent.click(await screen.findByRole("button", { name: /continue on whatsapp/i }));
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/couldn't confirm the request was recorded/i)).toBeInTheDocument();
    expect(h.openChat).not.toHaveBeenCalled();
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("fails closed when the server cannot resolve the saved order's lines", async () => {
    h.createOrder.mockResolvedValue({ id: ORDER, total_cents: 3000, currency: "MYR", commerce_quote: { grand_total_cents: 3000, lines: [] } });
    h.resolveRails.mockRejectedValue(new Error("[rail_resolution_failed] Order items unavailable"));
    await enterPaymentStep();
    expect(await screen.findByText(/payment options could not be checked/i)).toBeInTheDocument();
    expect(h.resolveRails).toHaveBeenCalledWith({ data: { order_id: ORDER } });
    expect(screen.queryByRole("button", { name: /continue on whatsapp/i })).toBeNull();
  });

  it("fails closed and retries when the server rail response is malformed", async () => {
    h.resolveRails
      .mockResolvedValueOnce({ rails: ["bank_transfer"], limited_by: [], free: false })
      .mockResolvedValueOnce({
        rails: [],
        limited_by: [{ product_id: 42, title: null, rails: ["card"] }],
        free: false,
      })
      .mockResolvedValueOnce({ rails: ["whatsapp"], limited_by: [], free: false });
    const client = await enterPaymentStep();
    const queryKey = ["checkout-rails", "store", ORDER];

    expect(await screen.findByText(/payment options could not be checked/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continue on whatsapp|checkout\.paysecurely/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry payment options/i }));
    await waitFor(() => expect(h.resolveRails).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(client.getQueryState(queryKey)).toMatchObject({ fetchStatus: "idle", status: "error" }));

    expect(await screen.findByText(/payment options could not be checked/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continue on whatsapp|checkout\.paysecurely/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry payment options/i }));
    await waitFor(() => expect(h.resolveRails).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(client.getQueryState(queryKey)).toMatchObject({ fetchStatus: "idle", status: "success" }));
    expect(await screen.findByRole("button", { name: /continue on whatsapp/i })).toBeEnabled();
  });

  it("does not leave previously resolved payment actions active during a rail refresh", async () => {
    h.resolveRails.mockResolvedValue({ rails: ["hitpay", "whatsapp"], limited_by: [], free: false });
    const client = await enterPaymentStep();
    expect(await screen.findByRole("button", { name: /checkout\.paysecurely/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue on whatsapp/i })).toBeInTheDocument();

    let finish!: (value: { rails: string[]; limited_by: never[]; free: boolean }) => void;
    h.resolveRails.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    let refresh!: Promise<void>;
    act(() => {
      refresh = client.refetchQueries({ queryKey: ["checkout-rails", "store", ORDER], type: "active" });
    });
    await waitFor(() => expect(client.getQueryState(["checkout-rails", "store", ORDER])?.fetchStatus).toBe("fetching"));

    expect(screen.queryByRole("button", { name: /checkout\.paysecurely/i })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/checking payment options/i);
    expect(screen.getByRole("button", { name: /checkout\.cardfpxwallet/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /continue on whatsapp/i })).toBeDisabled();

    await act(async () => {
      finish({ rails: ["hitpay"], limited_by: [], free: false });
      await refresh;
    });
    expect(await screen.findByRole("button", { name: /checkout\.paysecurely/i })).toBeInTheDocument();
  });

  it("replaces stale rails with an accessible retry state after a failed refresh", async () => {
    h.resolveRails.mockResolvedValue({ rails: ["hitpay", "whatsapp"], limited_by: [], free: false });
    const client = await enterPaymentStep();
    expect(await screen.findByRole("button", { name: /checkout\.paysecurely/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue on whatsapp/i })).toBeInTheDocument();

    h.resolveRails.mockRejectedValue(new Error("network unavailable"));
    await act(async () => {
      await client.refetchQueries({ queryKey: ["checkout-rails", "store", ORDER], type: "active" });
    });

    expect(await screen.findByText(/payment options could not be checked/i)).toBeInTheDocument();
    expect(client.getQueryData(["checkout-rails", "store", ORDER])).toMatchObject({ rails: ["hitpay", "whatsapp"] });
    expect(screen.queryByRole("button", { name: /checkout\.paysecurely/i })).toBeNull();
    expect(screen.getByRole("button", { name: /checkout\.cardfpxwallet/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /continue on whatsapp/i })).toBeDisabled();

    h.resolveRails.mockResolvedValue({ rails: ["hitpay"], limited_by: [], free: false });
    fireEvent.click(screen.getByRole("button", { name: /retry payment options/i }));
    expect(await screen.findByRole("button", { name: /checkout\.paysecurely/i })).toBeInTheDocument();
  });

  it("keeps a recorded HitPay attempt resumable when rail revalidation fails", async () => {
    h.resolveRails.mockResolvedValue({ rails: ["hitpay", "whatsapp"], limited_by: [], free: false });
    const client = await enterPaymentStep();
    h.claim.mockRejectedValue(new Error("[payment_attempt_exists] A HitPay payment was already started."));
    fireEvent.click(await screen.findByRole("button", { name: /continue on whatsapp/i }));
    const resume = await screen.findByRole("button", { name: /resume.*hitpay/i });
    expect(resume).toBeEnabled();

    const queryKey = ["checkout-rails", "store", ORDER];
    await waitFor(() => expect(client.getQueryState(queryKey)?.fetchStatus).toBe("idle"));
    await waitFor(() => expect(h.resolveRails).toHaveBeenCalledTimes(2));
    h.resolveRails.mockRejectedValue(new Error("rail read failed"));
    await act(async () => {
      await client.refetchQueries({ queryKey, type: "active" });
    });

    expect(screen.getByRole("button", { name: /resume.*hitpay/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /continue on whatsapp/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /resume.*hitpay/i }));
    await waitFor(() => expect(h.startHitpay).toHaveBeenCalledTimes(1));
  });

  it("waits for a recorded claim before opening the addressed chat", async () => {
    let finish!: (result: unknown) => void;
    h.claim.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    await enterPaymentStep();
    fireEvent.click(await screen.findByRole("button", { name: /continue on whatsapp/i }));
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    expect(h.claim).toHaveBeenCalledWith({ data: { order_id: ORDER } });
    expect(h.openChat).not.toHaveBeenCalled();
    finish({ ok: true, payment_id: "payment", whatsapp_number: "+60123456789", created: true });
    await waitFor(() => expect(h.openChat).toHaveBeenCalledTimes(1));
    expect(h.openChat.mock.calls[0][0]).toMatchObject({ phone: "+60123456789" });
    expect(h.openChat.mock.calls[0][0].message).toContain("BBBBBBBB");
  });

  it("keeps a readable retry path and message when the chat handoff is blocked", async () => {
    h.openChat.mockReturnValue({ ok: false, method: "blocked" });
    await enterPaymentStep();
    fireEvent.click(await screen.findByRole("button", { name: /continue on whatsapp/i }));
    expect(await screen.findByText(/whatsapp request awaiting review/i)).toBeInTheDocument();
    expect(screen.getByText(/if whatsapp did not open/i)).toHaveTextContent("+60123456789");
    expect(screen.getByText(/hi ilwir, i have a question about order/i)).toHaveTextContent("#BBBBBBBB");
    expect(screen.getByRole("link", { name: /open whatsapp/i })).toHaveAttribute("href", expect.stringMatching(/^whatsapp:\/\//));
  });

  it("lets the shopper resume an existing HitPay attempt without repeating the WhatsApp claim", async () => {
    h.resolveRails.mockResolvedValue({ rails: ["hitpay", "whatsapp"], limited_by: [], free: false });
    h.claim.mockRejectedValue(new Error("[payment_attempt_exists] A HitPay payment was already started."));
    await enterPaymentStep();
    fireEvent.click(await screen.findByRole("button", { name: /continue on whatsapp/i }));
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    const resume = await screen.findByRole("button", { name: /resume.*hitpay|checkout\.paysecurely/i });
    expect(resume).toBeEnabled();
    expect(screen.queryByRole("button", { name: /continue on whatsapp/i })).toBeNull();
    fireEvent.click(resume);
    await waitFor(() => expect(h.startHitpay).toHaveBeenCalledTimes(1));
    expect(h.claim).toHaveBeenCalledTimes(1);
  });

  it("hides competing payment actions when an existing payment needs reconciliation", async () => {
    h.resolveRails.mockResolvedValue({ rails: ["hitpay", "whatsapp", "duitnow"], limited_by: [], free: false });
    h.claim.mockRejectedValue(new Error("[payment_in_progress] Another payment is already recorded."));
    await enterPaymentStep();
    fireEvent.click(await screen.findByRole("button", { name: /continue on whatsapp/i }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continue on whatsapp|resume.*hitpay|checkout\.paysecurely/i })).toBeNull();
    expect(h.startHitpay).not.toHaveBeenCalled();
    expect(h.openChat).not.toHaveBeenCalled();
  });
});
