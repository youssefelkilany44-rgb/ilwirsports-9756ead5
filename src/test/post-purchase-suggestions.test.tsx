/**
 * Phase E Task 3 — the free claim must not be a dead end.
 *
 * A shopper who claims the free PDF lands on /checkout/success and the screen
 * offers them exactly nothing to do next: "View my orders" and "Continue
 * shopping". A five-star store converts that moment; this store dropped it.
 *
 * `pickPostPurchaseSuggestions` is the reducer behind the rail, kept pure and
 * exported so the rules are pinned by execution rather than by reading JSX:
 *   − never re-offer what the shopper just took (that is the one thing they
 *     provably already have),
 *   − never offer something they cannot actually buy (sold out, or no PDP to
 *     send them to),
 *   − never offer another MYR 0 freebie — the rail exists to SELL,
 *   − never more than three, because a receipt is not a category page.
 *
 * The rendering assertions below are the brand floor: every control has an
 * accessible name, and the rail carries no countdown, no "only N left", no
 * star rating and no review count. None of those numbers exist in this data,
 * so printing them would be invention.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, ...rest }: any) =>
    React.createElement(
      "a",
      { href: typeof to === "string" ? to.replace("$slug", params?.slug ?? "") : "#", ...rest },
      children,
    ),
}));

import {
  pickPostPurchaseSuggestions,
  PostPurchaseSuggestionsRail,
  type SuggestionProduct,
} from "@/components/store/PostPurchaseSuggestions";

afterEach(() => cleanup());

const product = (over: Partial<SuggestionProduct> & { id: string }): SuggestionProduct => ({
  slug: `slug-${over.id}`,
  title: `Product ${over.id}`,
  price_cents: 9900,
  currency: "MYR",
  product_variants: [{ id: `v-${over.id}`, available: 5 }],
  ...over,
});

describe("pickPostPurchaseSuggestions — what may be offered after a claim", () => {
  it("excludes the product that was just claimed, by id", () => {
    const picked = pickPostPurchaseSuggestions(
      [product({ id: "a" }), product({ id: "b" })],
      { productIds: ["a"] },
    );
    expect(picked.map((p) => p.id)).toEqual(["b"]);
  });

  it("excludes it by VARIANT id too — the receipt's order_items carry variants, not products", () => {
    const picked = pickPostPurchaseSuggestions(
      [product({ id: "a" }), product({ id: "b" })],
      { variantIds: ["v-a"] },
    );
    expect(picked.map((p) => p.id)).toEqual(["b"]);
  });

  it("excludes it by frozen title, the one key every receipt projection has", () => {
    const picked = pickPostPurchaseSuggestions(
      [product({ id: "a", title: "QA Free Dua Card" }), product({ id: "b" })],
      { titles: ["qa free dua card"] },
    );
    expect(picked.map((p) => p.id)).toEqual(["b"]);
  });

  it("returns at most three", () => {
    const picked = pickPostPurchaseSuggestions(
      ["a", "b", "c", "d", "e"].map((id) => product({ id })),
      {},
    );
    expect(picked).toHaveLength(3);
  });

  it("drops a sold-out product — a dead tap is worse than a shorter rail", () => {
    const picked = pickPostPurchaseSuggestions(
      [
        product({ id: "sold", product_variants: [{ id: "v-sold", available: 0, stock: 4 }] }),
        product({ id: "ok" }),
      ],
      {},
    );
    expect(picked.map((p) => p.id)).toEqual(["ok"]);
  });

  it("keeps a preorder product, which is sellable by design", () => {
    const picked = pickPostPurchaseSuggestions(
      [product({ id: "pre", preorder: true, product_variants: [{ id: "v-pre", available: 0 }] })],
      {},
    );
    expect(picked.map((p) => p.id)).toEqual(["pre"]);
  });

  it("drops another freebie — the rail exists to sell, not to hand out more", () => {
    const picked = pickPostPurchaseSuggestions(
      [product({ id: "free", price_cents: 0 }), product({ id: "paid" })],
      {},
    );
    expect(picked.map((p) => p.id)).toEqual(["paid"]);
  });

  it("drops a product with no slug — there is nowhere to send the shopper", () => {
    const picked = pickPostPurchaseSuggestions([product({ id: "x", slug: null })], {});
    expect(picked).toEqual([]);
  });

  it("tolerates null, undefined and junk rows instead of throwing", () => {
    expect(pickPostPurchaseSuggestions(null, {})).toEqual([]);
    expect(pickPostPurchaseSuggestions(undefined, {})).toEqual([]);
    expect(pickPostPurchaseSuggestions([null as never, product({ id: "a" })], {})).toHaveLength(1);
  });
});

describe("PostPurchaseSuggestionsRail — the surface a shopper reads", () => {
  it("renders the picks as named links to the PDP", () => {
    render(
      React.createElement(PostPurchaseSuggestionsRail, {
        products: [product({ id: "a", title: "ILWIR Home Kit", price_cents: 12900 })],
      }),
    );
    const link = screen.getByRole("link", { name: /ILWIR Home Kit/i });
    expect(link.getAttribute("href")).toBe("/product/slug-a");
    expect(screen.getByRole("region", { name: /complete the kit/i })).toBeTruthy();
  });

  it("renders nothing at all when there is nothing honest to offer", () => {
    const { container } = render(
      React.createElement(PostPurchaseSuggestionsRail, { products: [] }),
    );
    expect(container.innerHTML).toBe("");
  });

  it("carries no fake scarcity, countdown, rating or review count", () => {
    const { container } = render(
      React.createElement(PostPurchaseSuggestionsRail, {
        products: ["a", "b", "c"].map((id) => product({ id })),
      }),
    );
    const text = container.textContent ?? "";
    for (const banned of [
      /only \d+ left/i,
      /selling fast/i,
      /ends in/i,
      /hurry/i,
      /\d+(\.\d+)?\s*(★|stars?)/i,
      /\(\d+ reviews?\)/i,
      /\d+ people (are )?viewing/i,
    ]) {
      expect(text, `banned pattern ${banned} must not appear`).not.toMatch(banned);
    }
  });

  it("gives every card a 44px touch target and a price a shopper can read", () => {
    render(
      React.createElement(PostPurchaseSuggestionsRail, {
        products: [product({ id: "a", price_cents: 4500, currency: "MYR" })],
      }),
    );
    const link = screen.getByRole("link", { name: /Product a/i });
    expect(link.className).toMatch(/min-h-\[44px\]/);
    expect(screen.getByText(/45\.00/)).toBeTruthy();
  });
});

/**
 * Fix round 1 (M5): the sold-out filter must agree with what the CART would
 * sell. `cart-stock-gate.ts` skips the stock check for a kind whose inventory
 * policy is not finite (a `digital_download` resolves to `inventory: "none"`),
 * so a paid PDF with stock 0/NULL IS sellable — and the rail used to hide it.
 */
describe("pickPostPurchaseSuggestions — stock gate follows the capability resolver", () => {
  it("offers a digital download whose variant carries no stock", () => {
    const picked = pickPostPurchaseSuggestions(
      [
        product({
          id: "pdf",
          product_kind: "digital_download",
          product_variants: [{ id: "v-pdf", available: 0, stock: 0 }],
        }),
      ],
      {},
    );
    expect(picked.map((p) => p.id)).toEqual(["pdf"]);
  });

  it("still drops a sold-out PHYSICAL product (negative control)", () => {
    const picked = pickPostPurchaseSuggestions(
      [
        product({
          id: "kit",
          product_kind: "physical",
          product_variants: [{ id: "v-kit", available: 0, stock: 0 }],
        }),
      ],
      {},
    );
    expect(picked).toEqual([]);
  });

  it("drops a sold-out row that DECLARES finite inventory, even on a digital kind", () => {
    const picked = pickPostPurchaseSuggestions(
      [
        product({
          id: "limited",
          product_kind: "digital_download",
          inventory_policy: "finite",
          product_variants: [{ id: "v-limited", available: 0, stock: 0 }],
        }),
      ],
      {},
    );
    expect(picked).toEqual([]);
  });
});
