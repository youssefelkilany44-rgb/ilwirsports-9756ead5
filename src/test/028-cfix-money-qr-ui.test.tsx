import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

type FakeChannel = {
  on(type: string, filter: { table: string }, callback: () => void): FakeChannel;
};

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACTOR="11111111-1111-4111-8111-111111111111",QUOTE="a".repeat(64);
const actorState={user:{id:ACTOR,email:"payer@example.test"},authConfirmed:true,actorRevision:7,session:{user:{id:ACTOR},access_token:"fixture-only"}};
const quote={shipping_region:null as null|string,quote_hash:QUOTE,grand_total_cents:3000,currency:"MYR",lines:[{variant_id:VARIANT,product_id:ACTOR,quantity:2,unit_price_cents:1500}],membership_snapshot:{tier:"free"},product_discounts:[],order_discounts:[],base_subtotal_cents:3000,payable_shipping_cents:0,tax_cents:0};
const h = vi.hoisted(() => ({
  getQr: vi.fn(),
  resolveRails: vi.fn(),
  createOrder: vi.fn(),
  event: null as null | (() => void),
  status: null as null | ((status: string) => void),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, ...props }: React.PropsWithChildren<{ to?: string; search?: Record<string,string> }>) => (
    <a href={to+(search?"?"+new URLSearchParams(search).toString():"")} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (
    _name: string,
    setup: (channel: FakeChannel) => void,
    status: (value: string) => void,
  ) => {
    const channel: FakeChannel = {
      on: (_type: string, filter: { table: string }, callback: () => void) => {
        if (filter.table === "public_payment_methods") h.event = callback;
        return channel;
      },
    };
    setup(channel);
    h.status = status;
    return () => {};
  },
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => actorState,
}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>actorState}}));
vi.mock("@/lib/guest-checkout.functions",()=>({getGuestCheckoutRecoveryJourney:vi.fn()}));
vi.mock("@/lib/store-offers.functions",()=>({getStoreOffersPublic:vi.fn(async()=>[])}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/cart.functions", () => ({
  getCart: async () => ({
    items: [
      {
        variant_id: VARIANT,
        quantity: 2,
        product_variants: { price_cents: 1500, products: { title: "Training item" } },
      },
    ],
    subtotal: 3000,
    shipping: 0,
    currency: "MYR",
    all_digital: true,
  }),
}));
vi.mock("@/lib/orders.functions", () => ({
  createOrderFromCart: h.createOrder, getMemberCheckoutRecoveryJourney:vi.fn(),replayMemberCheckoutCreation:vi.fn(),
  getDuitnowQrPublicUrl: h.getQr,
  submitWhatsAppOrderClaim: vi.fn(),
  startHitpayCheckout: vi.fn(),
  submitStoreDuitNowProof: vi.fn(),
  getReceiptUploadUrl: vi.fn(),
  validateRewardCode: vi.fn(),
}));
vi.mock("@/lib/payment-methods.functions", () => ({
  getOrderCheckoutRails: h.resolveRails,
  getResolvedCheckoutRails: vi.fn(),
  getPublicPaymentMethods: async () => ({
    hitpayEnabled: true,
    hitpayReady: true,
    whatsappEnabled: false,
    whatsappReady: false,
    duitnowEnabled: true,
    duitnowReady: true,
    whatsappNumber: null,
    domainRules: { store: { hitpay: true, whatsapp: false, duitnow: true } },
  }),
}));
vi.mock("@/lib/external-open", () => ({ openWhatsAppChat: vi.fn(), openWhatsAppShare: vi.fn() }));
vi.mock("@/lib/flex-order-state.functions", () => ({ markFlexOrderState: vi.fn() }));
vi.mock("@/lib/duitnow-ocr.functions", () => ({ analyzeDuitNowReceipt: vi.fn() }));
vi.mock("@/lib/store-preview.functions", () => ({
  getPreviewCart: vi.fn(),
  createPreviewCheckout: vi.fn(),
  simulatePreviewPayment: vi.fn(),
}));
vi.mock("@/components/payments/HitPayEmbed", () => ({ HitPayEmbed: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => null }));
vi.mock("@/hooks/useCommerceQuote", () => ({
  useCommerceQuote: () => ({
    data: quote,refetch:vi.fn(),
    isFetching: false,
    isError: false,
  }),
  parseQuoteLineIssues: () => [],
}));
vi.mock("@/lib/commerce-events", () => ({
  trackBeginCheckout: vi.fn(),
  trackAddShippingInfo: vi.fn(),
  trackAddPaymentInfo: vi.fn(),
}));

import { Checkout } from "@/components/store/Checkout";

beforeEach(() => {
  onlineManager.setOnline(true);
  quote.shipping_region=null;
  window.localStorage.clear(); window.sessionStorage.clear();
  h.event = null;
  h.status = null;
  h.getQr.mockReset().mockResolvedValue({ url: "https://verified.invalid/one" });
  h.resolveRails.mockReset().mockResolvedValue({ rails: ["duitnow"], limited_by: [], free: false });
  h.createOrder.mockReset().mockImplementation(async({data})=>({id:ORDER,user_id:ACTOR,guest_token:null,status:"pending",payment_mode:"live",creation_request_id:data.creation_request_id,total_cents:3000,currency:"MYR",commerce_quote:quote}));
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

async function enterPaymentStep(
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  }),
) {
  render(
    <QueryClientProvider client={client}>
      <Checkout source="live" mode="real" />
    </QueryClientProvider>,
  );
  fireEvent.change(await screen.findByLabelText("checkout.fullName"), {
    target: { value: "Test Customer" },
  });
  fireEvent.change(screen.getByLabelText("checkout.phone"), { target: { value: "0123456789" } });
  fireEvent.click(screen.getByRole("button", { name: "checkout.continue" }));
  await waitFor(() => expect(h.createOrder).toHaveBeenCalledTimes(1));
  return client;
}

describe("checkout current payment QR", () => {
  it("replaces and then removes the displayed QR on realtime settings updates", async () => {
    await enterPaymentStep();
    expect(await screen.findByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
      "src",
      "https://verified.invalid/one",
    );
    h.getQr.mockResolvedValue({ url: "https://verified.invalid/two" });
    act(() => h.event!());
    await waitFor(() =>
      expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
        "src",
        "https://verified.invalid/two",
      ),
    );
    h.getQr.mockResolvedValue({ url: null });
    act(() => h.event!());
    expect(await screen.findByText(/payment QR is unavailable/i)).toBeInTheDocument();
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    expect(screen.queryByRole("link", { name: /checkout.downloadQr/i })).toBeNull();
  });

  it("rechecks on channel failure and reconnect without retaining an old destination", async () => {
    await enterPaymentStep();
    await screen.findByAltText("checkout.duitnowQrAlt");
    h.getQr.mockRejectedValue(new Error("offline"));
    act(() => h.status!("CHANNEL_ERROR"));
    expect(await screen.findByText(/payment QR is unavailable/i)).toBeInTheDocument();
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    h.getQr.mockResolvedValue({ url: "https://verified.invalid/reconnected" });
    act(() => h.status!("SUBSCRIBED"));
    await waitFor(() =>
      expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
        "src",
        "https://verified.invalid/reconnected",
      ),
    );
  });

  it("distinguishes an unconfigured QR from a failed settings read", async () => {
    h.getQr.mockResolvedValue({ url: null });
    await enterPaymentStep();
    expect(await screen.findByText(/disabled or not configured/i)).toBeInTheDocument();
    h.getQr.mockRejectedValue(new Error("read failed"));
    act(() => h.event!());
    expect(await screen.findByText(/could not check.*payment QR/i)).toBeInTheDocument();
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("hides a previously verified QR while a background refresh is in flight", async () => {
    const client = await enterPaymentStep();
    expect(await screen.findByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
      "src",
      "https://verified.invalid/one",
    );

    let finish!: (value: { url: string }) => void;
    h.getQr.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const refresh = client.refetchQueries({ queryKey: ["duitnow-qr"], type: "active" });
    await waitFor(() => expect(client.getQueryState(["duitnow-qr",ACTOR,7,ORDER,"live"])?.fetchStatus).toBe("fetching"));

    expect(client.getQueryData(["duitnow-qr",ACTOR,7,ORDER,"live"])).toEqual({ url: "https://verified.invalid/one" });
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    expect(screen.queryByRole("link", { name: /checkout.downloadQr/i })).toBeNull();
    expect(screen.queryByText(/checking the payment QR|checking payment options/i)).toBeNull();

    await act(async () => {
      finish({ url: "https://verified.invalid/refreshed" });
      await refresh;
    });
    expect(await screen.findByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
      "src",
      "https://verified.invalid/refreshed",
    );
  });

  it("hides the prior QR after a failed background refresh and exposes retry", async () => {
    const client = await enterPaymentStep();
    await screen.findByAltText("checkout.duitnowQrAlt");
    h.getQr.mockRejectedValue(new Error("offline"));

    await act(async () => {
      await client.refetchQueries({ queryKey: ["duitnow-qr"], type: "active" });
    });
    expect(await screen.findByText(/could not check.*payment QR/i)).toBeInTheDocument();
    expect(client.getQueryData(["duitnow-qr",ACTOR,7,ORDER,"live"])).toEqual({ url: "https://verified.invalid/one" });
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    expect(screen.queryByRole("link", { name: /checkout.downloadQr/i })).toBeNull();

    h.getQr.mockResolvedValue({ url: "https://verified.invalid/retried" });
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() =>
      expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
        "src",
        "https://verified.invalid/retried",
      ),
    );
  });

  it("discards the cached QR on channel failure until a fresh read succeeds", async () => {
    const client = await enterPaymentStep();
    await screen.findByAltText("checkout.duitnowQrAlt");
    let finish!: (value: { url: string }) => void;
    h.getQr.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    act(() => h.status!("CHANNEL_ERROR"));
    await waitFor(() => expect(client.getQueryState(["duitnow-qr",ACTOR,7,ORDER,"live"])?.fetchStatus).toBe("fetching"));
    expect(client.getQueryData(["duitnow-qr",ACTOR,7,ORDER,"live"])).toBeUndefined();
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    await act(async () => finish({ url: "https://verified.invalid/while-reconnecting" }));
    await waitFor(() => expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute("src", "https://verified.invalid/while-reconnecting"));
  });

  it("hides a successful cached QR immediately when the browser goes offline", async () => {
    await enterPaymentStep();
    await screen.findByAltText("checkout.duitnowQrAlt");
    act(() => onlineManager.setOnline(false));
    await waitFor(() => expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull());
    expect(screen.queryByRole("link", { name: /checkout.downloadQr/i })).toBeNull();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("responds to browser offline and online events after a successful QR read", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "onLine");
    try {
      await enterPaymentStep();
      await screen.findByAltText("checkout.duitnowQrAlt");
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
      act(() => window.dispatchEvent(new Event("offline")));
      await waitFor(() => expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull());
      h.getQr.mockResolvedValue({ url: "https://verified.invalid/browser-online" });
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
      act(() => window.dispatchEvent(new Event("online")));
      await waitFor(() =>
        expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
          "src",
          "https://verified.invalid/browser-online",
        ),
      );
    } finally {
      if (original) Object.defineProperty(navigator, "onLine", original);
      else Reflect.deleteProperty(navigator, "onLine");
    }
  });

  it("hides a paused cached QR until a reconnect fetch returns the current destination", async () => {
    const client = await enterPaymentStep();
    await screen.findByAltText("checkout.duitnowQrAlt");
    act(() => {
      onlineManager.setOnline(false);
      h.status!("CHANNEL_ERROR");
    });
    await waitFor(() => expect(client.getQueryState(["duitnow-qr",ACTOR,7,ORDER,"live"])?.fetchStatus).toBe("paused"));
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    let complete!: (result: { url: string }) => void;
    h.getQr.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(client.getQueryState(["duitnow-qr",ACTOR,7,ORDER,"live"])?.fetchStatus).toBe("fetching"));
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    await act(async () => complete({ url: "https://verified.invalid/after-reconnect" }));
    await waitFor(() =>
      expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute(
        "src",
        "https://verified.invalid/after-reconnect",
      ),
    );
  });

  it("does not show a prior same-device cache entry while a new read is pending", async () => {
    let finish!: (value: { url: string | null }) => void;
    h.getQr.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    client.setQueryData(["duitnow-qr",ACTOR,7,ORDER,"live"], { url: "https://stale.invalid/old" });
    await enterPaymentStep(client);
    await waitFor(()=>expect(h.getQr).toHaveBeenCalled());
    expect(screen.queryByText(/checking the payment QR|checking payment options/i)).toBeNull();
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
    await act(async () => {
      finish({ url: null });
    });
    expect(await screen.findByText(/payment QR is unavailable/i)).toBeInTheDocument();
    expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
  });

  it("keeps all three consumers free of the legacy fallback and guards stale query data", () => {
    for (const file of [
      "src/components/store/Checkout.tsx",
      "src/components/leagues/flex/FlexJoinSheet.tsx",
      "src/routes/leagues.$leagueId.register.$seasonId.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain('qr.isSuccess && qr.fetchStatus === "idle"');
      expect(source).toContain(".isOnline && qr.isSuccess");
      expect(source).toContain("qr.isError");
      expect(source).toContain("disabled or not configured");
      expect(source).not.toContain('?? "/duitnow-qr.png"');
      expect(source).toContain("refetchInterval:");
    }
    expect(readFileSync("src/lib/use-realtime-payment-methods.ts", "utf8")).toContain('resetQueries({ queryKey: ["duitnow-qr"] })');
  });
});

describe("R110 member postcode validation",()=>{
 it("keeps invalid Malaysian postcode in the shipping form without creating an order identity",async()=>{
  quote.shipping_region="MY";
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  render(<QueryClientProvider client={client}><Checkout source="live" mode="real"/></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("checkout.fullName"),{target:{value:"Test Customer"}});
  fireEvent.change(screen.getByLabelText("checkout.phone"),{target:{value:"0123456789"}});
  for(const [id,value] of [["addr","Test address"],["city","Kuala Lumpur"],["post","123423"]]){
   fireEvent.change(document.getElementById(id)!,{target:{value}});
  }
  fireEvent.click(screen.getByRole("button",{name:"checkout.continue"}));
  await waitFor(()=>expect(document.getElementById("post")).toHaveAttribute("aria-invalid","true"));
  expect(h.createOrder).not.toHaveBeenCalled();
  expect(Object.keys(localStorage).filter(k=>k.startsWith("ilwir:checkout-creation:"))).toHaveLength(0);
  fireEvent.change(document.getElementById("post")!,{target:{value:"50000"}});
  expect(document.getElementById("post")).not.toHaveAttribute("aria-invalid","true");
 });
});

describe("R111 production mode transition",()=>{
 it("contains a rejected QR read even with the production throw-on-error default",async()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false,throwOnError:true},mutations:{retry:false}}});
  await enterPaymentStep(client);
  await screen.findByAltText("checkout.duitnowQrAlt");
  h.getQr.mockRejectedValue(new Error("[duitnow_qr_unavailable]"));
  act(()=>h.event!());
  await screen.findByText(/could not check.*payment QR/i);
  expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
 });
 it("keeps the old sandbox order visible and provides recovery when switched to live",async()=>{
  h.createOrder.mockImplementation(async({data})=>({id:ORDER,user_id:ACTOR,guest_token:null,status:"pending",payment_mode:"sandbox",creation_request_id:data.creation_request_id,total_cents:3000,currency:"MYR",commerce_quote:quote}));
  h.getQr.mockResolvedValue({url:"/sandbox-duitnow-test.svg"});
  await enterPaymentStep();
  await screen.findByAltText("checkout.duitnowQrAlt");
  h.resolveRails.mockResolvedValue({rails:[],selected_rails:["hitpay","duitnow","whatsapp"],limited_by:[],free:false,hold_reason:"mode_changed"});
  h.getQr.mockRejectedValue(new Error("[duitnow_qr_unavailable]"));
  act(()=>h.event!());
  expect(await screen.findByTestId("checkout-payment-reconciliation")).toBeInTheDocument();
  expect(screen.getByRole("link",{name:"Check saved order status"})).toHaveAttribute("href","/checkout/success?order_id="+ORDER);
  expect(screen.getByRole("button",{name:/checkout.cardFpxWallet/})).toBeDisabled();
  expect(screen.getByRole("button",{name:/store.checkout.duitNowQr/})).toBeDisabled();
  expect(screen.getByRole("button",{name:"Continue on WhatsApp"})).toBeDisabled();
  expect(screen.queryByText(/payment options temporarily unavailable/i)).toBeNull();
  expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
  expect(screen.queryByText("Checkout is paused, please try again shortly.")).toBeNull();
  expect(h.createOrder).toHaveBeenCalledTimes(1);
  h.resolveRails.mockResolvedValue({rails:["duitnow"],limited_by:[],free:false});
  h.getQr.mockResolvedValue({url:"/sandbox-duitnow-test.svg"});
  act(()=>h.event!());
  expect(await screen.findByAltText("checkout.duitnowQrAlt")).toHaveAttribute("src","/sandbox-duitnow-test.svg");
 });
});

describe("R113 owner QR parity",()=>{
 it("shows one direct configured owner preview with only a safe test QR download",async()=>{
  h.createOrder.mockImplementation(async({data})=>({id:ORDER,user_id:ACTOR,guest_token:null,status:"pending",payment_mode:"sandbox",creation_request_id:data.creation_request_id,total_cents:3000,currency:"MYR",commerce_quote:quote}));
  h.getQr.mockResolvedValue({url:"/sandbox-duitnow-test.svg",owner_preview_url:"https://verified.invalid/blue-qr"});
  await enterPaymentStep();
  expect(await screen.findByAltText("Configured Live DuitNow QR (owner preview)")).toHaveAttribute("src","https://verified.invalid/blue-qr");
  expect(screen.getByRole("link",{name:"Download test QR"})).toHaveAttribute("href","/sandbox-duitnow-test.svg");
  expect(screen.queryByAltText("checkout.duitnowQrAlt")).toBeNull();
  expect(screen.queryByRole("button",{name:"Show configured QR"})).toBeNull();
  expect(screen.getByText(/can transfer real money/i)).toBeInTheDocument();
  h.getQr.mockResolvedValue({url:"/sandbox-duitnow-test.svg",owner_preview_url:"https://verified.invalid/new-blue-qr"});
  act(()=>h.event!());
  await waitFor(()=>expect(screen.getByAltText("Configured Live DuitNow QR (owner preview)")).toHaveAttribute("src","https://verified.invalid/new-blue-qr"));
  h.getQr.mockResolvedValue({url:"/sandbox-duitnow-test.svg"});
  act(()=>h.event!());
  expect(await screen.findByAltText("checkout.duitnowQrAlt")).toHaveAttribute("src","/sandbox-duitnow-test.svg");
  expect(screen.queryByAltText("Configured Live DuitNow QR (owner preview)")).toBeNull();
 });
});

describe("R112 unstarted checkout continuity",()=>{
 it("replaces the mode and QR from the server without creating another order",async()=>{
  h.createOrder.mockImplementation(async({data})=>({id:ORDER,user_id:ACTOR,guest_token:null,status:"pending",payment_mode:"sandbox",creation_request_id:data.creation_request_id,total_cents:3000,currency:"MYR",commerce_quote:quote}));
  h.resolveRails.mockResolvedValue({rails:["duitnow"],limited_by:[],free:false,payment_mode:"sandbox",payment_revision:0});
  h.getQr.mockResolvedValue({url:"/sandbox-duitnow-test.svg"});
  await enterPaymentStep();
  await screen.findByAltText("checkout.duitnowQrAlt");
  expect(screen.queryByText("Sandbox",{exact:true})).toBeNull();
  h.resolveRails.mockResolvedValue({rails:["duitnow"],limited_by:[],free:false,payment_mode:"live",payment_revision:1});
  h.getQr.mockResolvedValue({url:"https://verified.invalid/live"});
  act(()=>h.event!());
  await waitFor(()=>expect(screen.getByAltText("checkout.duitnowQrAlt")).toHaveAttribute("src","https://verified.invalid/live"));
  expect(screen.queryByText("Live",{exact:true})).toBeNull();
  expect(h.createOrder).toHaveBeenCalledTimes(1);
 });
});
