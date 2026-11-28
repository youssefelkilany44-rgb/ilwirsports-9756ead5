import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ACTOR="11111111-1111-4111-8111-111111111111",PAYMENT="dddddddd-dddd-4ddd-8ddd-dddddddddddd",QUOTE="a".repeat(64);
const actorState={user:{id:ACTOR,email:"payer@example.test"},authConfirmed:true,actorRevision:7,session:{user:{id:ACTOR},access_token:"fixture-only"}};
const quote={shipping_region:null,quote_hash:QUOTE,grand_total_cents:3000,currency:"MYR",lines:[{variant_id:VARIANT,product_id:ACTOR,quantity:2,unit_price_cents:1500}],membership_snapshot:{tier:"free"},product_discounts:[],order_discounts:[],base_subtotal_cents:3000,payable_shipping_cents:0,tax_cents:0};
const makeOrder=(creation_request_id:string,overrides:Record<string,unknown>={})=>({id:ORDER,user_id:ACTOR,guest_token:null,status:"pending",payment_mode:"live",creation_request_id,total_cents:3000,currency:"MYR",commerce_quote:quote,...overrides});
const queryKey=["checkout-rails",ACTOR,7,"store",ORDER];
const h = vi.hoisted(() => ({
  resolveRails: vi.fn(),
  resolvePublicRails: vi.fn(),
  claim: vi.fn(),
  openChat: vi.fn(),
  navigate: vi.fn(),
  createOrder: vi.fn(),
  startHitpay: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => <a href={to} {...props}>{children}</a>,
  useNavigate: () => h.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/auth",()=>({useAuth:()=>actorState}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>actorState}}));
vi.mock("@/lib/guest-checkout.functions",()=>({recoverGuestCheckoutCreation:vi.fn(),getGuestCheckoutRecoveryJourney:vi.fn()}));
vi.mock("@/lib/store-offers.functions",()=>({getStoreOffersPublic:vi.fn(async()=>[])}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/cart.functions", () => ({ getCart: async () => ({
  items: [{ variant_id: VARIANT, quantity: 2, product_variants: { price_cents: 1500, products: { title: "Training item" } } }],
  subtotal: 3000, shipping: 0, currency: "MYR", all_digital: true,
}) }));
vi.mock("@/lib/orders.functions", () => ({
  createOrderFromCart: h.createOrder, recoverMemberCheckoutCreation:vi.fn(),getMemberCheckoutRecoveryJourney:vi.fn(),replayMemberCheckoutCreation:vi.fn(),
  submitWhatsAppOrderClaim: h.claim,
  startHitpayCheckout: h.startHitpay, submitStoreDuitNowProof: vi.fn(), getReceiptUploadUrl: vi.fn(),
  getDuitnowQrPublicUrl: vi.fn(async () => null), validateRewardCode: vi.fn(),
}));
vi.mock("@/lib/payment-methods.functions", () => ({ getOrderCheckoutRails: h.resolveRails, getResolvedCheckoutRails: h.resolvePublicRails }));
vi.mock("@/lib/use-realtime-payment-methods", () => ({
  useRealtimePaymentMethods: () => ({
    hitpayEnabled: true, hitpayReady: true, whatsappEnabled: true, whatsappReady: true,
    duitnowEnabled: true, duitnowReady: true, isOnline:true,isLive:true, whatsappNumber: "+60123456789", refetch: vi.fn(),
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
  useCommerceQuote: () => ({ data: quote, isFetching: false, isError: false,refetch:vi.fn() }),
  parseQuoteLineIssues: () => [],
}));
vi.mock("@/lib/commerce-events", () => ({ trackBeginCheckout: vi.fn(), trackAddShippingInfo: vi.fn(), trackAddPaymentInfo: vi.fn() }));

import { Checkout } from "@/components/store/Checkout";

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear(); window.sessionStorage.clear();
  h.createOrder.mockImplementation(async({data})=>makeOrder(data.creation_request_id));
  h.resolveRails.mockResolvedValue({ rails: ["whatsapp"], limited_by: [], free: false });
  h.claim.mockResolvedValue({ ok: true, payment_id: PAYMENT, whatsapp_number: "+60123456789", created: true });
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
    expect(h.resolveRails).toHaveBeenCalledWith(expect.objectContaining({data:{order_id:ORDER,sync_payment_mode:true}}));
    expect(h.resolvePublicRails).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /continue on whatsapp/i })).toBeNull();
  });

  it("member checkout rejects a guest capability before resolving rails; guest route owns its separate capability flow",async()=>{
    h.createOrder.mockImplementation(async({data})=>makeOrder(data.creation_request_id,{guest_token:GUEST}));
    await enterPaymentStep();
    await waitFor(()=>expect(h.toast.error).toHaveBeenCalledWith(expect.stringMatching(/confirmation is uncertain/i)));
    expect(h.resolveRails).not.toHaveBeenCalled();expect(h.resolvePublicRails).not.toHaveBeenCalled();expect(h.claim).not.toHaveBeenCalled();expect(h.startHitpay).not.toHaveBeenCalled();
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
    h.createOrder.mockImplementation(async({data})=>makeOrder(data.creation_request_id,{commerce_quote:{...quote,lines:[]}}));
    h.resolveRails.mockRejectedValue(new Error("[rail_resolution_failed] Order items unavailable"));
    await enterPaymentStep();
    expect(await screen.findByText(/payment options could not be checked/i)).toBeInTheDocument();
    expect(h.resolveRails).toHaveBeenCalledWith(expect.objectContaining({data:{order_id:ORDER,sync_payment_mode:true}}));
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
      refresh = client.refetchQueries({ queryKey: queryKey, type: "active" });
    });
    await waitFor(() => expect(client.getQueryState(queryKey)?.fetchStatus).toBe("fetching"));

    expect(screen.getByRole("button", { name: /checkout\.paysecurely/i })).toBeDisabled();
    expect(screen.queryByText(/checking payment options/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /checkout\.paysecurely/i }));
    expect(h.startHitpay).not.toHaveBeenCalled();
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
      await client.refetchQueries({ queryKey: queryKey, type: "active" });
    });

    expect(await screen.findByText(/payment options could not be checked/i)).toBeInTheDocument();
    expect(client.getQueryData(queryKey)).toMatchObject({ rails: ["hitpay", "whatsapp"] });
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
    expect(h.claim).toHaveBeenCalledWith(expect.objectContaining({data:{order_id:ORDER}}));
    expect(h.openChat).not.toHaveBeenCalled();
    finish({ ok: true, payment_id: PAYMENT, whatsapp_number: "+60123456789", created: true });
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

  it("reports a thrown chat handoff while retaining a verified claim and contact fallback",async()=>{
    h.openChat.mockImplementation(()=>{throw Error("synthetic blocked handoff")});
    await enterPaymentStep();
    fireEvent.click(await screen.findByRole("button",{name:/continue on whatsapp/i}));
    await waitFor(()=>expect(h.toast.warning).toHaveBeenCalledWith(expect.stringMatching(/order is recorded/i)));
    expect(await screen.findByText(/whatsapp request awaiting review/i)).toBeInTheDocument();
    expect(h.claim).toHaveBeenCalledTimes(1);expect(h.startHitpay).not.toHaveBeenCalled();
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
