import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductRailView } from "@/lib/store/product-rail-policy";
import type { PublicPaymentMethods } from "@/lib/hitpay-settings.types";

const h = vi.hoisted(() => ({
  payments: vi.fn(),
  wishlist: vi.fn(),
  product: vi.fn(),
  command: vi.fn(),
  events: {} as Record<string, () => void>,
  cleaned: vi.fn(),
  filters:[] as string[],
  actorRevision:1,
}));
vi.mock("@/lib/auth",()=>({useAuth:()=>({user:{id:"owner"},session:{user:{id:"owner"}},authConfirmed:true,actorRevision:h.actorRevision})}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>({user:{id:"owner"},session:{user:{id:"owner"}},authConfirmed:true,actorRevision:h.actorRevision})}}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (_topic: string, setup: (ch: any) => void) => {
    const channel = { on: (_event: string, filter: {table: string;filter?:string}, handler: () => void) => {
      if(filter.filter)h.filters.push(filter.filter);
      h.events[filter.table] = handler;
      return channel;
    } };
    setup(channel);
    return () => { h.cleaned(); };
  },
}));
vi.mock("@/lib/payment-methods.functions", () => ({ getPublicPaymentMethods: h.payments }));
vi.mock("@/lib/wishlist-admin.functions", () => ({ getWishlistAlertStats: h.wishlist }));
vi.mock("@/lib/store/product-rail-management.functions", () => ({
  getProductRailManagement: h.product,
  confirmProductRailManagement: h.command,
}));
import { useRealtimePaymentMethods } from "@/lib/use-realtime-payment-methods";
import { Route } from "@/routes/admin.store.wishlist";
import { ProductRailControls } from "@/routes/admin.store.products/-product-rail-controls";

class Boundary extends React.Component<React.PropsWithChildren, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  render() {
    return this.state.crashed ? <div>Whole admin page crashed</div> : this.props.children;
  }
}
const clients: QueryClient[] = [];
function show(content: React.ReactNode) {
  // The deployed query-client defaults to throwing non-auth query failures.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, throwOnError: true }, mutations: { retry: false } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <Boundary>{content}</Boundary>
    </QueryClientProvider>,
  );
}
const flags = { hitpay: true, whatsapp: false, duitnow: false };
const payment: PublicPaymentMethods = {
  acceptingNewPayments: true,
  hitpayEnabled: true,
  whatsappEnabled: false,
  duitnowEnabled: false,
  hitpayReady: true,
  whatsappReady: false,
  duitnowReady: false,
  hitpay_ready: true,
  whatsapp_ready: false,
  duitnow_ready: false,
  allowed_for_domain: ["hitpay"],
  whatsappNumber: null,
  duitnowQrImageUrl: null,
  duitnowAccountName: null,
  duitnowAccountNumber: null,
  domainRules: {
    store: flags,
    memberships: flags,
    boosts: flags,
    flex_league: flags,
    team_league: flags,
  },
  updatedAt: null,
};
const id = "11111111-1111-4111-8111-111111111111";
const view: ProductRailView = {
  product_id: id,
  revision: "a".repeat(32),
  configuration_revision: "b".repeat(32),
  paid: true,
  active: true,
  boost: false,
  saved: flags,
  mode: "sandbox",
  rails: [
    {
      rail: "hitpay",
      saved: true,
      global_enabled: true,
      provider_configured: true,
      domain_allowed: true,
      effective: true,
      reason: "available",
    },
    {
      rail: "whatsapp",
      saved: false,
      global_enabled: false,
      provider_configured: false,
      domain_allowed: true,
      effective: false,
      reason: "global_disabled",
    },
    {
      rail: "duitnow",
      saved: false,
      global_enabled: false,
      provider_configured: false,
      domain_allowed: true,
      effective: false,
      reason: "global_disabled",
    },
  ],
};
function CatalogueWithPaymentStatus() {
  const state = useRealtimePaymentMethods("store");
  return (
    <>
      <h1>Products</h1>
      <button disabled={!state.hitpayReady}>Pay</button>
      {state.isError && <button onClick={() => void state.refetch()}>Retry payment status</button>}
    </>
  );
}
beforeEach(() => {
  onlineManager.setOnline(true);
  h.events = {};
  h.filters=[];
  h.cleaned.mockReset();
  h.payments
    .mockReset()
    .mockRejectedValue(new Error("[payment_unavailable] Verified payment authority unavailable."));
  h.wishlist.mockReset().mockRejectedValue(new Error("wishlist_alert_health_unavailable"));
  h.product.mockReset().mockRejectedValue(new Error("Configuration unavailable"));
  h.command.mockReset();
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
});
describe("Production query boundary regression", () => {
  it("keeps the catalog mounted and payment actions unavailable during authority failure; retry restores verified status", async () => {
    show(<CatalogueWithPaymentStatus />);
    expect(await screen.findByRole("button", { name: "Retry payment status" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Products" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay" })).toBeDisabled();
    h.payments.mockResolvedValue(payment);
    fireEvent.click(screen.getByRole("button", { name: "Retry payment status" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Pay" })).toBeEnabled());
    expect(screen.queryByText("Whole admin page crashed")).toBeNull();
  });
  it("shows an actionable wishlist outage, not a route crash or fabricated empty totals; retry reads real stats", async () => {
    const Page = Route.options.component as React.ComponentType;
    show(<Page />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/wishlist/i);
    expect(screen.queryByText("Total saves")).toBeNull();
    expect(screen.queryByText("Whole admin page crashed")).toBeNull();
    h.wishlist.mockResolvedValue({
      enabled: false,
      totalSaves: 7,
      guestEmails: 0,
      confirmedItemPreferences: 2,
      alertsByType: { back_in_stock: 0, price_drop: 0, low_stock: 0 },
      legacySentUnverified: 0,
      alertsFailed: 0,
      alertsAmbiguous: 0,
      stuckEvents: 0,
      queueCounts: {},
      topProducts: [],
      recentEvents: [],
      recentLogs: [],
      basis: "provider_acceptance_not_inbox_delivery",
      inbox_delivered: null,
      activation: "disabled",
    });
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Total saves")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
  });
  it("subscribes checkout to every quoted product and invalidates the order rail read on change",async()=>{
    const other="22222222-2222-4222-8222-222222222222";
    h.payments.mockResolvedValue(payment);
    function CheckoutRailWatch(){useRealtimePaymentMethods({domain:"store",productIds:[other,id,id]});return <p>Checkout</p>;}
    const mounted=show(<CheckoutRailWatch/>);
    const client=clients[clients.length-1];
    const key=["checkout-rails","guest","order"];
    client.setQueryData(key,{rails:["hitpay","whatsapp"]});
    expect(h.filters).toContain("id=in.("+id+","+other+")");
    act(()=>h.events.products());
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    mounted.unmount();expect(h.cleaned).toHaveBeenCalled();
  });
  it("shows catalog-confirmed free claims even while payment authority is unavailable", () => {
    show(<ProductRailControls productId={id} catalogPaymentKind="free" />);
    expect(screen.getByText("Free claim: no payment required.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Payment methods/ })).toBeNull();
    expect(h.product).not.toHaveBeenCalled();
    expect(h.command).not.toHaveBeenCalled();
  });
  it("never offers ILWIR gateway settings for a catalog-confirmed external product", () => {
    show(<ProductRailControls productId={id} catalogPaymentKind="external" />);
    expect(screen.getByText("External checkout: no ILWIR payment methods.")).toBeInTheDocument();
    expect(h.product).not.toHaveBeenCalled();
  });
  it("uses an independent locally handled status query for admin diagnostics", async () => {
    function AdminStatus() {
      const state = useRealtimePaymentMethods({ domain: "store", errorToastHandledLocally: true });
      return <p>{state.isError ? "Payment status unavailable" : "Checking"}</p>;
    }
    show(<AdminStatus />);
    await screen.findByText("Payment status unavailable");
    const q = clients[clients.length - 1]
      .getQueryCache()
      .find({ queryKey: ["payment-methods", "store", "local-status"] });
    expect(q?.meta?.errorToastHandledLocally).toBe(true);
  });
  it("shows free claims without paid-method switches or mutations", async () => {
    h.product.mockResolvedValue({ ...view, paid: false });
    show(<ProductRailControls productId={id} />);
    fireEvent.click(screen.getByRole("button", { name: /Payment methods/ }));
    expect(await screen.findByText("Free claim: no payment required.")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "HitPay preference" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Preview change" })).toBeNull();
    expect(h.command).not.toHaveBeenCalled();
  });
  it("synchronizes an externally saved product method without page reload and releases its socket", async () => {
    h.product.mockResolvedValue(view);
    const mounted = show(<ProductRailControls productId={id} />);
    fireEvent.click(screen.getByRole("button", { name: /Payment methods/ }));
    expect(await screen.findByRole("switch", { name: "WhatsApp preference" })).not.toBeChecked();
    expect(h.events.products).toBeTypeOf("function");
    const changed = {
      ...view,
      revision: "c".repeat(32),
      saved: { ...view.saved, whatsapp: true },
      rails: view.rails.map((r) =>
        r.rail === "whatsapp" ? { ...r, saved: true } : r,
      ),
    };
    h.product.mockResolvedValue(changed);
    const started = Date.now();
    act(() => h.events.products());
    await waitFor(() => expect(screen.getByRole("switch", { name: "WhatsApp preference" })).toBeChecked());
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(h.command).not.toHaveBeenCalled();
    mounted.unmount();
    expect(h.cleaned).toHaveBeenCalled();
  });
  it("updates Sandbox/Live labels and selected methods from the verified global event without a reload", async () => {
    h.product.mockResolvedValue(view);
    show(<ProductRailControls productId={id} />);
    fireEvent.click(screen.getByRole("button", { name: /Payment methods/ }));
    expect(await screen.findByTestId("product-rail-mode")).toHaveTextContent("Sandbox mode");
    const changed = { ...view, configuration_revision: "d".repeat(32), mode: "live" as const };
    h.product.mockResolvedValue(changed);
    act(() => h.events.public_payment_methods());
    await waitFor(() => expect(screen.getByTestId("product-rail-mode")).toHaveTextContent("Live mode"));
    expect(h.command).not.toHaveBeenCalled();
  });
  it("saves a product switch with one click and re-reads the committed flags",async()=>{
    h.product.mockResolvedValue(view);
    const proposedFlags={...view.saved,whatsapp:true};
    const changed={...view,revision:"c".repeat(32),saved:proposedFlags};
    h.command.mockResolvedValueOnce({state:"preview",current:view,proposed:{...view,saved:proposedFlags},blockers:[],confirm_token:"fixture-confirmation-only"});
    h.command.mockImplementationOnce(async()=>{h.product.mockResolvedValue(changed);return {state:"confirmed",audit_id:id,replayed:false,read_back:"verified"};});
    show(<ProductRailControls productId={id}/>);
    fireEvent.click(screen.getByRole("button",{name:/Payment methods/}));
    fireEvent.click(await screen.findByRole("switch",{name:"WhatsApp preference"}));
    await waitFor(()=>expect(screen.getByRole("switch",{name:"WhatsApp preference"})).toBeChecked());
    expect(h.command).toHaveBeenCalledTimes(2);
    expect(h.command.mock.calls[0][0].data).toEqual({product_id:id,payment_rails:proposedFlags});
    expect(h.command.mock.calls[1][0].data).toEqual({product_id:id,payment_rails:proposedFlags,revision:view.revision,configuration_revision:view.configuration_revision,confirm_token:"fixture-confirmation-only"});
    expect(screen.queryByRole("button",{name:"Preview change"})).toBeNull();
    expect(screen.queryByRole("button",{name:"Confirm change"})).toBeNull();
  });
  it("rejects an outdated product snapshot before sending the confirmation",async()=>{
    h.product.mockResolvedValue(view);
    h.command.mockResolvedValueOnce({state:"preview",current:{...view,revision:"c".repeat(32)},proposed:{...view,saved:{...view.saved,whatsapp:true}},blockers:[],confirm_token:"fixture"});
    show(<ProductRailControls productId={id}/>);
    fireEvent.click(screen.getByRole("button",{name:/Payment methods/}));
    fireEvent.click(await screen.findByRole("switch",{name:"WhatsApp preference"}));
    await screen.findByText("Payment settings changed elsewhere. Try the switch again.");
    expect(h.command).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("switch",{name:"WhatsApp preference"})).not.toBeChecked();
  });
  it("does not turn a background fetch into an error and handles a real refresh failure locally",async()=>{
    h.product.mockResolvedValue(view);
    show(<ProductRailControls productId={id}/>);
    fireEvent.click(screen.getByRole("button",{name:/Payment methods/}));
    await screen.findByRole("switch",{name:"HitPay preference"});
    let resolve!:(v:ProductRailView)=>void;
    h.product.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
    act(()=>{void clients[0].invalidateQueries({queryKey:["product-rail-management",id]});});
    await waitFor(()=>expect(resolve).toBeTypeOf("function"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("switch",{name:"HitPay preference"})).toBeChecked();
    await act(async()=>resolve(view));
    h.product.mockRejectedValue(new Error("authority unavailable"));
    await clients[0].invalidateQueries({queryKey:["product-rail-management",id]});
    expect(await screen.findByRole("alert")).toHaveTextContent("Latest payment settings could not be refreshed");
    expect(screen.getByRole("switch",{name:"WhatsApp preference"})).toBeDisabled();
    h.product.mockResolvedValue(view);
    fireEvent.click(screen.getByRole("button",{name:"Retry"}));
    await waitFor(()=>expect(screen.getByRole("switch",{name:"WhatsApp preference"})).toBeEnabled());
    expect(h.command).not.toHaveBeenCalled();
  });
  it("does not allow the last method to be switched off on an active paid product",async()=>{
    h.product.mockResolvedValue(view);
    show(<ProductRailControls productId={id}/>);
    fireEvent.click(screen.getByRole("button",{name:/Payment methods/}));
    fireEvent.click(await screen.findByRole("switch",{name:"HitPay preference"}));
    await screen.findByText("Keep at least one payment method enabled for this paid product.");
    expect(h.command).not.toHaveBeenCalled();
  });
});
