/**
 * Fix round 1 (M1) — the "Complete the kit" rail excludes what the buyer
 * already owns by VARIANT id, but neither receipt read selected
 * `order_items.variant_id`. In production `variantIds` was always [], so the
 * rail fell back to the frozen title alone and a paid PDF renamed after
 * purchase was suggested straight back to its buyer.
 *
 * These execute both server reads and inspect the `order_items(...)` embed they
 * actually request, and that the variant id comes back on each item.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ orderColumns: [] as string[] }));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => {
        validate = fn;
        return chain;
      },
      handler: (fn: any) => (input: any) => fn({ ...input, data: validate(input?.data) }),
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/rate-limit.server", () => ({ checkRateLimit: () => ({ ok: true }) }));
vi.mock("@/lib/store/order-fulfilment.server", () => ({ orderFulfilmentLinesById: async () => null }));

const ORDER_ID = "a099bd6d-0000-4000-8000-000000000001";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const TOKEN = "11111111-2222-4333-8444-555555555555";

/** A fake that answers an order only with the item fields its select names. */
function fakeClient() {
  return {
    from: (table: string) => {
      let columns = "";
      const builder: any = {
        select: (c: string) => {
          columns = c ?? "";
          if (table === "orders") mocks.orderColumns.push(columns);
          return builder;
        },
        eq: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          if (table !== "orders") return { data: null, error: null };
          const embed = /order_items\(([^)]*)\)/.exec(columns)?.[1] ?? "";
          const fields = embed.split(",").map((f) => f.trim());
          const item: Record<string, unknown> = { id: "i1", product_title: "Renamed PDF" };
          if (fields.includes("variant_id")) item.variant_id = "v-pdf";
          return {
            data: { id: ORDER_ID, user_id: USER_ID, status: "paid", guest_expires_at: null, order_items: [item] },
            error: null,
          };
        },
        then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return builder;
    },
  };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeClient() }));

import { getOrderByToken } from "@/lib/guest-checkout.functions";
import { getOrderReceiptStatus } from "@/lib/payment-debug.functions";

beforeEach(() => {
  mocks.orderColumns = [];
});

describe("receipt reads carry order_items.variant_id", () => {
  it("the GUEST token read returns each item's variant_id", async () => {
    const res: any = await (getOrderByToken as any)({ data: { order_id: ORDER_ID, token: TOKEN } });
    expect(res.order_items[0].variant_id).toBe("v-pdf");
  });

  it("the SIGNED-IN read returns each item's variant_id", async () => {
    const res: any = await (getOrderReceiptStatus as any)({
      data: { order_id: ORDER_ID },
      context: { supabase: fakeClient(), userId: USER_ID },
    });
    expect(res.order_items[0].variant_id).toBe("v-pdf");
  });
});
