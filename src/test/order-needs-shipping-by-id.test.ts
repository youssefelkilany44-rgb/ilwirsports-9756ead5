/**
 * Phase E Task 1 — review finding IMPORTANT 2.
 *
 * `orderNeedsShippingById` decides whether the receipt email may promise
 * shipping and tracking. It was shipped covered only by source pins
 * ("the string `orderNeedsShipping` appears in the file"), which means the
 * boolean could be inverted tomorrow and the suite would stay green while
 * every jersey receipt said "nothing to ship".
 *
 * This file executes the function against a Supabase double and asserts the
 * RETURNED boolean for every branch of its resolution chain:
 *
 *   1. `orders.commerce_quote.lines` present and usable  → orderNeedsShipping(lines)
 *   2. no usable quote (legacy order)                    → catalogue kind via the variant embed
 *   3. nothing readable                                  → `true` (the pre-Phase-E copy)
 *
 * Every positive has a negative control, so neither half can be satisfied by a
 * hardcoded answer. The mutation check that proves the pins were insufficient
 * is recorded in `.superpowers/sdd/phase-e/task-1-report.md`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

/** What the double will answer for each read, set per test. */
let ordersResult: Result;
let itemsResult: Result;
/** Every select() the code under test issued, so we can assert the real shape. */
let ordersSelects: string[];
let itemsSelects: string[];
/** Set to make a read throw instead of returning an error envelope. */
let ordersThrows = false;
let itemsThrows = false;

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "orders") {
        return {
          select: (columns: string) => {
            ordersSelects.push(columns);
            if (ordersThrows) throw new Error("orders read exploded");
            return {
              eq: () => ({ maybeSingle: async () => ordersResult }),
            };
          },
        };
      }
      if (table === "order_items") {
        return {
          select: (columns: string) => {
            itemsSelects.push(columns);
            if (itemsThrows) throw new Error("order_items read exploded");
            return { eq: async () => itemsResult };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
    auth: { admin: {} },
  },
}));
// Imported at guest-account.server's top level; never called by this file.
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: vi.fn() }));

import { orderNeedsShippingById } from "@/lib/guest-account.server";

const ORDER_ID = "08a3e917-0000-4000-8000-000000000000";

/** `order_items` rows as the variant embed returns them. */
const items = (...kinds: Array<string | null>) =>
  kinds.map((product_kind, i) => ({
    variant_id: `v${i}`,
    variant: { products: product_kind === null ? null : { product_kind } },
  }));

const quote = (...lines: Array<Record<string, unknown>>) => ({
  data: { commerce_quote: { lines } },
  error: null,
});

beforeEach(() => {
  ordersSelects = [];
  itemsSelects = [];
  ordersThrows = false;
  itemsThrows = false;
  // Defaults that would give the WRONG answer if the branch under test were
  // skipped, so a short-circuit shows up as a failure rather than a pass.
  ordersResult = { data: null, error: null };
  itemsResult = { data: [], error: null };
});

describe("orderNeedsShippingById — branch 1: the quote lines are the authority", () => {
  it("returns true for a shipping line", async () => {
    ordersResult = quote({ product_kind: "physical", delivery_method: "shipping" });
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
    // It really read the column, and never fell through to the items.
    expect(ordersSelects).toEqual(["commerce_quote"]);
    expect(itemsSelects).toEqual([]);
  });

  it("returns FALSE for the live PDF order's line shape", async () => {
    // product_kind is the inventory projection; delivery_method is the truth.
    ordersResult = quote({ product_kind: "power_up", delivery_method: "download" });
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
    expect(itemsSelects).toEqual([]);
  });

  it("returns false for an account-unlock-only order", async () => {
    ordersResult = quote({ product_kind: "power_up", delivery_method: "account_unlock" });
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
  });

  it("returns true for a mixed order", async () => {
    ordersResult = quote(
      { product_kind: "power_up", delivery_method: "download" },
      { product_kind: "physical", delivery_method: "shipping" },
    );
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("returns true for a legacy quote line with no delivery_method", async () => {
    ordersResult = quote({ product_kind: "physical" });
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("the quote wins over the catalogue kinds (they are not consulted)", async () => {
    // The items say "physical" loudly. The quote says download. The quote wins,
    // and the items are never even read.
    ordersResult = quote({ product_kind: "power_up", delivery_method: "download" });
    itemsResult = { data: items("physical", "physical"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
    expect(itemsSelects).toEqual([]);
  });
});

describe("orderNeedsShippingById — branch 2: legacy order, catalogue kind via the variant", () => {
  it("falls through to the items when the order has no commerce_quote", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: items("physical"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
    // Phase C (C6): order_items has no product_id — the product is reached
    // through the variant. A `products:product_id(...)` embed would error.
    expect(itemsSelects).toHaveLength(1);
    expect(itemsSelects[0]).toContain("variant:variant_id(products(product_kind))");
    expect(itemsSelects[0]).not.toContain("products:product_id");
  });

  it("CONTROL: a digital-only legacy order does not ship", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: items("digital_download"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
  });

  it("a legacy order mixing a download and a jersey still ships", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: items("digital_download", "physical"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("CONTROL: a power-up-only legacy order does not ship", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: items("power_up"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
  });

  it("an empty lines array is not a usable quote and falls through", async () => {
    ordersResult = quote();
    itemsResult = { data: items("digital_download"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
    expect(itemsSelects).toHaveLength(1);
  });

  it("a quote READ ERROR falls through rather than short-circuiting to true", async () => {
    ordersResult = { data: null, error: { message: "permission denied" } };
    itemsResult = { data: items("digital_download"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
    expect(itemsSelects).toHaveLength(1);
  });

  it("a thrown quote read also falls through", async () => {
    ordersThrows = true;
    itemsResult = { data: items("digital_download"), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(false);
  });
});

describe("orderNeedsShippingById — branch 3: unreadable means keep the shipping copy", () => {
  /**
   * The asymmetry is deliberate. An over-cautious shipping promise is
   * recoverable; telling a jersey buyer "nothing to ship" is not.
   */
  it("returns true when the items read errors", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: null, error: { message: "permission denied" } };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("returns true when the items read throws", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsThrows = true;
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("returns true when there are no items at all", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: [], error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("returns true when every item's product kind is missing", async () => {
    ordersResult = { data: { commerce_quote: null }, error: null };
    itemsResult = { data: items(null, null), error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });

  it("returns true for an order that does not exist", async () => {
    ordersResult = { data: null, error: null };
    itemsResult = { data: null, error: null };
    await expect(orderNeedsShippingById(ORDER_ID)).resolves.toBe(true);
  });
});
