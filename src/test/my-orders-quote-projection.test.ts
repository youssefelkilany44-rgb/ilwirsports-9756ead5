/**
 * Phase E Task 2 — review round 1, finding MINOR D.
 *
 * `getMyOrders` is an UNPAGINATED list: it returns every order a customer has
 * ever placed. Adding the whole `commerce_quote` jsonb to the projection means
 * the response carries the full money snapshot — quote hash, per-line pricing,
 * totals, currency, shipping arithmetic — multiplied by the order history, when
 * the card reads exactly two fields per line.
 *
 * `quoteLinesForCard` is the reducer that bounds it. It is pure and exported so
 * the shape is pinned by execution rather than by a source grep: the card's
 * whole digital/physical decision rests on these two keys surviving, and on
 * nothing else leaking into a payload that grows without limit.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { quoteLinesForCard } from "@/lib/store/order-quote-lines";

/** A realistic snapshot, shaped like the live PDF order (a099bd6d). */
const FULL_QUOTE = {
  quote_hash: "e".repeat(64),
  currency: "MYR",
  subtotal_cents: 1900,
  shipping_cents: 0,
  grand_total_cents: 1900,
  lines: [
    {
      variant_id: "11111111-1111-1111-1111-111111111111",
      product_id: "22222222-2222-2222-2222-222222222222",
      product_title: "Match Prep PDF",
      product_kind: "power_up",
      delivery_method: "download",
      inventory_policy: "digital",
      quantity: 1,
      unit_price_cents: 1900,
      line_total_cents: 1900,
      customisation: { values: { name: "YUSUF" } },
    },
  ],
};

describe("quoteLinesForCard — the card's two fields, and nothing else", () => {
  it("keeps the fulfilment keys the card actually reads", () => {
    const lines = quoteLinesForCard(FULL_QUOTE);
    expect(lines).toEqual([{ product_kind: "power_up", delivery_method: "download" }]);
  });

  it("drops the money snapshot and every per-line price", () => {
    const serialised = JSON.stringify(quoteLinesForCard(FULL_QUOTE));
    for (const leaked of [
      "quote_hash",
      "grand_total_cents",
      "unit_price_cents",
      "line_total_cents",
      "subtotal_cents",
      "shipping_cents",
      "inventory_policy",
      "customisation",
      "YUSUF",
    ]) {
      expect(serialised, `${leaked} must not reach the client`).not.toContain(leaked);
    }
  });

  it("is smaller than the snapshot it replaces", () => {
    expect(JSON.stringify(quoteLinesForCard(FULL_QUOTE)).length).toBeLessThan(
      JSON.stringify(FULL_QUOTE).length,
    );
  });

  it("preserves line ORDER and count for a mixed order", () => {
    const lines = quoteLinesForCard({
      lines: [
        { product_kind: "physical", delivery_method: "shipping", unit_price_cents: 9900 },
        { product_kind: "power_up", delivery_method: "download", unit_price_cents: 1900 },
      ],
    });
    expect(lines).toEqual([
      { product_kind: "physical", delivery_method: "shipping" },
      { product_kind: "power_up", delivery_method: "download" },
    ]);
  });

  it("normalises a missing delivery atom to null rather than inventing one", () => {
    // A pre-015 line carries no atom. order-fulfilment.ts owns that fallback;
    // this reducer must not pre-empt it with a guess.
    expect(quoteLinesForCard({ lines: [{ product_kind: "physical" }] })).toEqual([
      { product_kind: "physical", delivery_method: null },
    ]);
  });

  it("returns null for anything that is not a quote with lines", () => {
    expect(quoteLinesForCard(null)).toBeNull();
    expect(quoteLinesForCard(undefined)).toBeNull();
    expect(quoteLinesForCard({})).toBeNull();
    expect(quoteLinesForCard({ lines: null })).toBeNull();
    expect(quoteLinesForCard({ lines: "nope" })).toBeNull();
    expect(quoteLinesForCard("a string")).toBeNull();
  });

  it("an empty lines array stays an empty array, not null", () => {
    // `[]` and `null` mean different things to `mayMentionShipping`: an empty
    // array is a quote that exists and lists nothing shippable; null is no
    // quote at all. Collapsing them would flip the legacy fallback.
    expect(quoteLinesForCard({ lines: [] })).toEqual([]);
  });

  it("skips a line that is not an object instead of throwing", () => {
    expect(quoteLinesForCard({ lines: [null, "x", { product_kind: "physical" }] })).toEqual([
      { product_kind: "physical", delivery_method: null },
    ]);
  });
});

describe("the reducer is not orphaned — getMyOrders actually applies it", () => {
  /**
   * The reducer being correct is worthless if the handler forgot to call it.
   * `getMyOrders` is a `createServerFn` wrapper whose handler cannot be invoked
   * under happy-dom (createMiddleware), so this is a source pin — stated as
   * such rather than implied. The BEHAVIOUR either side of the seam is proven
   * by execution: this file proves the reduction, and
   * `orders-card-digital-actions.test.tsx` builds its fixtures by running this
   * same function, so the card is proven against the shape the server emits.
   */
  const SRC = readFileSync(join(process.cwd(), "src/lib/orders.functions.ts"), "utf8");

  it("imports the reducer from the pure module", () => {
    expect(SRC).toContain("quoteLinesForCard");
    expect(SRC).toContain("order-quote-lines");
  });

  it("emits `quote_lines` through it", () => {
    expect(SRC).toMatch(/let quote_lines = quoteLinesForCard\(commerce_quote\)/);
    // C2-02 moved the push to also carry each item's own delivery (computed from
    // the full snapshot before it is dropped). The behaviour pinned here is the
    // same: `quote_lines` leaves the server only through the reducer.
    expect(SRC).toMatch(
      /rows\.push\(\{ \.\.\.rest, quote_lines, order_items: cardOrderItems\(rest\.order_items, commerce_quote\) \}\)/,
    );
  });

  it("does NOT return the raw snapshot alongside it", () => {
    // Destructured out, not copied over: a stale consumer must fail loudly
    // rather than silently read an empty object.
    expect(SRC).toMatch(/const \{ commerce_quote, \.\.\.rest \} = row/);
    expect(SRC).not.toMatch(/commerce_quote,\s*quote_lines/);
  });
});
