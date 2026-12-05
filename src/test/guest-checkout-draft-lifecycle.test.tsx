import React from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { saveGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";
import { reconcilePersonalizationActor } from "@/lib/personalization-draft-session";

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  confirmed: true,
  loading: false,
  search: { variant: "11111111-1111-4111-8111-111111111111", qty: 2, slug: "alpha-jersey", draft: "22222222-2222-4222-8222-222222222222" },
  navigate: vi.fn(), quote: vi.fn(), create: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user, authConfirmed: mocks.confirmed, loading: mocks.loading, actorRevision: 1 }) }));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>({user:mocks.user,authConfirmed:mocks.confirmed,loading:mocks.loading,actorRevision:1,session:mocks.user?{user:mocks.user,access_token:"fixture-token"}:null})}}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => mocks.search }), useNavigate: () => mocks.navigate, Link: ({children}: {children:React.ReactNode}) => <a>{children}</a>,
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({ ...await importOriginal<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store-offers.functions", () => ({ getStoreOffersPublic: vi.fn(async () => []) }));
vi.mock("@/lib/ucp/guest-cart.functions", () => ({ readUcpGuestCart: vi.fn() }));
vi.mock("@/lib/orders.functions", () => ({ STORE_CURRENCY: "MYR", getMemberCheckoutRecoveryJourney: vi.fn() }));
vi.mock("@/lib/store.functions", () => ({ getProduct: vi.fn(async () => ({ product: { title: "Alpha Jersey" } })) }));
vi.mock("@/lib/guest-checkout.functions", () => ({ createGuestOrder: mocks.create, replayGuestCheckoutCreation:vi.fn(),getGuestCheckoutRecoveryJourney:vi.fn(), startHitpayGuestCheckout: vi.fn(), validateGuestRewardCode: vi.fn() }));
vi.mock("@/hooks/useCommerceQuote", () => ({ useCommerceQuote: (...args: unknown[]) => mocks.quote(...args) }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/store/GuestManualPaymentPanel", () => ({ GuestManualPaymentPanel: () => null }));
vi.mock("@/components/payments/HitPayEmbed", () => ({ HitPayEmbed: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => <p>Quoted total</p> }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) => ({
      "store.kit.summary.kit": "Your kit",
      "store.kit.summary.oneSize": "One size",
      "store.kit.summary.quantity": "Quantity",
      "store.kit.mode.name_number": "Name + number",
      "store.kit.cart.namePrefix": "Name",
      "store.kit.cart.noPrefix": "No.",
      "store.kit.samePrint": "same print",
      "store.kit.checkout.configureKit": "Configure kit",
    } as Record<string, string>)[key] ?? key,
  }),
}));

import { Route } from "@/routes/checkout.guest";
const GuestCheckoutRoute = Route.options.component as React.ComponentType;

function page(client: QueryClient) {
  return <QueryClientProvider client={client}><GuestCheckoutRoute /></QueryClientProvider>;
}

beforeEach(() => {
  window.sessionStorage.clear();
  mocks.user = null;
  mocks.confirmed = true;
  mocks.loading = false;
  mocks.search.slug = "alpha-jersey";
  vi.clearAllMocks();
  mocks.quote.mockReturnValue({ data: null, isFetching: false, isError: false });
  reconcilePersonalizationActor(null, undefined);
  saveGuestPersonalizationDraft({ variant_id: mocks.search.variant, slug: "alpha-jersey", quantity: 2,
    customization: { config_revision: "33333333-3333-4333-8333-333333333333",
      values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" } },
  }, window.sessionStorage, mocks.search.draft);
});
afterEach(cleanup);

describe("guest checkout private draft recovery", () => {
  it("hydrates server markup before restoring the private kit without a hydration error", async () => {
    const client = new QueryClient();
    const container = document.createElement("div");
    container.innerHTML = renderToString(page(client));
    document.body.appendChild(container);
    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => { root = hydrateRoot(container, page(client), { onRecoverableError }); });
      expect(container.textContent).toContain("Name + number · Name YUSUF · No. 07");
      expect(onRecoverableError).not.toHaveBeenCalled();
    } finally {
      act(() => root?.unmount());
      container.remove();
      client.clear();
    }
  });

  it("does not read private storage during SSR even if auth was previously confirmed", () => {
    const client = new QueryClient();
    const html = renderToString(page(client));
    expect(html).toContain("common.loading");
    expect(html).not.toContain("YUSUF");
    expect(mocks.quote).not.toHaveBeenCalled();
  });

  it("keeps unknown auth recoverable without loading another actor's kit or requiring login", () => {
    mocks.confirmed = false;
    render(page(new QueryClient()));
    expect(screen.getByRole("button", { name: "common.retry" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your kit" })).toBeNull();
    expect(mocks.quote).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("restores 07 for the confirmed guest then drops it and shipping PII on account switch", () => {
    const client = new QueryClient();
    const view = render(page(client));
    expect(screen.getByRole("region", { name: "Your kit" })).toHaveTextContent("Name + number · Name YUSUF · No. 07");
    const email = document.querySelector<HTMLInputElement>('input[type="email"]')!;
    fireEvent.change(email, { target: { value: "private@example.com" } });
    reconcilePersonalizationActor("11111111-1111-4111-8111-111111111119", null);
    mocks.user = { id: "11111111-1111-4111-8111-111111111119" };
    view.rerender(page(client));
    expect(screen.queryByText(/YUSUF/)).toBeNull();
    expect(document.querySelector<HTMLInputElement>('input[type="email"]')?.value).toBe("");
    expect(screen.getByRole("button", { name: "Configure kit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to secure payment" })).toBeDisabled();
  });

  it("fails closed on a missing draft even if a stale quote is cached", () => {
    window.sessionStorage.clear();
    mocks.quote.mockReturnValue({ data: { grand_total_cents: 8900, currency: "MYR" }, isFetching: false, isError: false });
    render(page(new QueryClient()));
    expect(mocks.quote.mock.calls.at(-1)?.[2]).toBe(false);
    expect(screen.queryByText("Quoted total")).toBeNull();
    expect(screen.getByRole("button", { name: "Continue to secure payment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Configure kit" }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/product/$slug", params: { slug: "alpha-jersey" } });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("refuses a draft belonging to another product slug", () => {
    mocks.search.slug = "other-product";
    render(page(new QueryClient()));
    expect(screen.queryByRole("region", { name: "Your kit" })).toBeNull();
    expect(screen.getByRole("button", { name: "Continue to secure payment" })).toBeDisabled();
  });
});

describe("R110 guest postcode validation",()=>{
 it("shows field-specific Malaysian postcode guidance and never creates an invalid order",async()=>{
  mocks.quote.mockReturnValue({data:{shipping_region:"MY",grand_total_cents:8900,currency:"MYR",quote_hash:"a".repeat(64),lines:[]},isFetching:false,isError:false});
  render(page(new QueryClient()));
  for(const [id,value] of [["guest-email","buyer@example.test"],["guest-name","Test Buyer"],["guest-phone","0123456789"],["guest-address","Test address"],["guest-city","Kuala Lumpur"],["guest-postcode","123423"]]){
    fireEvent.change(await waitFor(()=>{const el=document.getElementById(id);if(!el)throw Error(id);return el;}),{target:{value}});
  }
  fireEvent.click(screen.getByRole("button",{name:"Continue to secure payment"}));
  await waitFor(()=>expect(document.getElementById("guest-postcode")).toHaveAttribute("aria-invalid","true"));
  expect(mocks.create).not.toHaveBeenCalled();
  expect(Object.keys(sessionStorage).filter(k=>k.startsWith("ilwir:checkout-creation:"))).toHaveLength(0);
 });
 it("retains a confirmed guest quote while refreshing",()=>{
  mocks.quote.mockReturnValue({data:{shipping_region:"MY",grand_total_cents:8900,currency:"MYR",lines:[]},isFetching:true,isError:false});
  render(page(new QueryClient()));
  expect(screen.getByText("Quoted total")).toBeInTheDocument();
 });
});
