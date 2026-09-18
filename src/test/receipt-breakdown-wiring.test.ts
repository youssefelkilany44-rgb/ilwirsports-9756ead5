/**
 * 011-T012 receipt breakdown wiring.
 *
 * The order-receipt template already rendered Subtotal/Discount/Shipping lines,
 * but neither production caller (guest + member) passed those fields, so every
 * receipt showed only a total. This test proves the persisted order columns are
 * now read and forwarded, and that absent/zero lines are omitted rather than
 * rendered as "MYR 0.00".
 */
import { describe, expect, it, vi } from "vitest";

const ORDER_ID = "11111111-2222-3333-4444-555555555555";

type OrderRow = {
  subtotal_cents: number | null;
  shipping_cents: number | null;
  discount_cents: number | null;
};

function mockSupabase(row: OrderRow | null) {
  const maybeSingle = vi.fn(async () => ({ data: row, error: null }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  return { from: vi.fn(() => ({ select })), __maybeSingle: maybeSingle };
}

describe("011-T012 receipt breakdown wiring", () => {
  it("reads the persisted order columns", async () => {
    const { fetchOrderBreakdownForTest } = await import("@/lib/guest-account.server");
    const db = mockSupabase({ subtotal_cents: 12900, shipping_cents: 1000, discount_cents: 1000 });
    const out = await fetchOrderBreakdownForTest(db as any, ORDER_ID, "MYR");
    expect(out).toEqual({
      subtotalFormatted: "MYR 129.00",
      shippingFormatted: "MYR 10.00",
      discountFormatted: "-MYR 10.00",
    });
  });

  it("omits zero shipping and zero discount instead of rendering MYR 0.00", async () => {
    const { fetchOrderBreakdownForTest } = await import("@/lib/guest-account.server");
    const db = mockSupabase({ subtotal_cents: 12900, shipping_cents: 0, discount_cents: 0 });
    const out = await fetchOrderBreakdownForTest(db as any, ORDER_ID, "MYR");
    expect(out).toEqual({ subtotalFormatted: "MYR 129.00" });
    expect(out).not.toHaveProperty("shippingFormatted");
    expect(out).not.toHaveProperty("discountFormatted");
  });

  it("renders nothing when the order row is absent", async () => {
    const { fetchOrderBreakdownForTest } = await import("@/lib/guest-account.server");
    const db = mockSupabase(null);
    const out = await fetchOrderBreakdownForTest(db as any, ORDER_ID, "MYR");
    expect(out).toEqual({});
  });
});
