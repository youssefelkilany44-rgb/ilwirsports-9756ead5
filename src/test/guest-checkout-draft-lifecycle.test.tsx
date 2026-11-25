import React from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { saveGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";
import { reconcilePersonalizationActor } from "@/lib/personalization-draft-session";

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  confirmed: true,
  loading: false,
  search: {
    variant: "11111111-1111-4111-8111-111111111111" as string | undefined,
    qty: 2,
    slug: "alpha-jersey",
    draft: "22222222-2222-4222-8222-222222222222",
  },
  navigate: vi.fn(),
  quote: vi.fn(),
  create: vi.fn(),
  artwork: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user, authConfirmed: mocks.confirmed, loading: mocks.loading }) }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => mocks.search }), useNavigate: () => mocks.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ucp/guest-cart.functions", () => ({ readUcpGuestCart: vi.fn() }));
vi.mock("@/lib/orders.functions", () => ({ STORE_CURRENCY: "MYR" }));
vi.mock("@/lib/store.functions", () => ({ getProduct: vi.fn(async () => ({ product: { title: "Alpha Jersey" } })) }));
vi.mock("@/lib/store/guest-cart-artwork.functions", () => ({ getGuestCartArtwork: mocks.artwork }));
vi.mock("@/lib/store-offers.functions", () => ({
  getStoreOffersPublic: vi.fn(async () => ({ gwp: null })),
}));
vi.mock("@/lib/guest-checkout.functions", () => ({ createGuestOrder: mocks.create, startHitpayGuestCheckout: vi.fn(), validateGuestRewardCode: vi.fn() }));
vi.mock("@/hooks/useCommerceQuote", () => ({ useCommerceQuote: (...args: unknown[]) => mocks.quote(...args) }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/payments/HitPayEmbed", () => ({ HitPayEmbed: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => <p>Quoted total</p> }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

import { Route } from "@/routes/checkout.guest";
const GuestCheckoutRoute = Route.options.component as React.ComponentType;

function page(client: QueryClient) {
  return <QueryClientProvider client={client}><GuestCheckoutRoute /></QueryClientProvider>;
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.removeItem("ilwir_guest_cart");
  mocks.search.variant = "11111111-1111-4111-8111-111111111111";
  mocks.user = null;
  mocks.confirmed = true;
  mocks.loading = false;
  mocks.search.slug = "alpha-jersey";
  vi.clearAllMocks();
  mocks.artwork.mockResolvedValue([]);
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
    reconcilePersonalizationActor("member-A", null);
    mocks.user = { id: "member-A" };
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

describe("guest checkout public artwork", () => {
  const firstVariant = "11111111-1111-4111-8111-111111111111";
  const secondVariant = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const artwork = {
    variantId: firstVariant,
    productId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    slug: "alpha-jersey",
    title: "Verified shirt",
    variantLabel: "M · Emerald",
    image: "/store/cart.jpg",
    fallbackImage: null,
  };

  it("renders verified single-item art and sends only identity while preserving quote input", async () => {
    mocks.artwork.mockResolvedValue([artwork]);
    const client = new QueryClient();
    const view = render(page(client));
    await screen.findByText("M · Emerald");
    const selected = screen.getByRole("region", { name: "Selected item" });
    expect(selected).toHaveTextContent("Verified shirt");
    expect(selected).toHaveTextContent("Quantity 2");
    expect(selected.querySelector("img")?.getAttribute("src")).toBe("/store/cart.jpg");
    expect(mocks.artwork).toHaveBeenCalledWith({ data: { variantIds: [firstVariant] } });
    expect(mocks.quote.mock.calls.at(-1)?.[0].items).toEqual([
      expect.objectContaining({
        variant_id: firstVariant,
        quantity: 2,
        customization: expect.objectContaining({
          values: expect.objectContaining({ player_number: "07" }),
        }),
      }),
    ]);
    view.unmount();
    client.clear();
  });

  it("binds multi-cart artwork to each actual variant and keeps quantity controls authoritative", async () => {
    mocks.search.variant = undefined;
    mocks.search.slug = "";
    window.localStorage.setItem(
      "ilwir_guest_cart",
      JSON.stringify([
        { variant_id: firstVariant, quantity: 2, title: "Untrusted title" },
        { variant_id: secondVariant, quantity: 1, title: "Untrusted second title" },
      ]),
    );
    mocks.artwork.mockResolvedValue([
      artwork,
      {
        ...artwork,
        variantId: secondVariant,
        title: "Verified shorts",
        variantLabel: "L",
        image: "/store/shorts.jpg",
      },
    ]);
    const client = new QueryClient();
    const view = render(page(client));
    await screen.findByText("Verified shorts");
    expect(screen.queryByText(/Untrusted/)).toBeNull();
    expect(screen.queryByText(firstVariant.slice(0, 8))).toBeNull();
    expect(mocks.artwork).toHaveBeenCalledWith({
      data: { variantIds: [firstVariant, secondVariant] },
    });
    expect(view.container.querySelectorAll("img")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Increase Verified shirt quantity" }));
    expect(mocks.quote.mock.calls.at(-1)?.[0].items).toEqual([
      { variant_id: firstVariant, quantity: 3 },
      { variant_id: secondVariant, quantity: 1 },
    ]);
    expect(mocks.create).not.toHaveBeenCalled();
    view.unmount();
    client.clear();
  });
});
