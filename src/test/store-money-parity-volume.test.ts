import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { computeVolumeDiscount } from "@/lib/store-offers";

/**
 * Journey C: 3 x RM79 Signal Jersey crosses the qty>=3 volume tier that was
 * seeded live on 2026-09-06.
 *
 * `store_volume_tiers` was empty until that seed, so neither of the defects
 * below had ever fired in production. Seeding an active rule switched both on:
 *
 *  - signed-in persisted the discount with the request-scoped client and never
 *    read `error`, inside a block whose catch swallows throws;
 *  - guest had no volume logic at all, while the cart renders the discount
 *    from a table anon can read.
 *
 * Either way the customer is shown one price and charged another.
 */

const state = vi.hoisted(() => ({
  tiers: [] as any[],
  tiersError: null as { code?: string; message: string } | null,
  updateError: null as { code?: string; message: string } | null,
  /** what the row reports AFTER the write - a trigger may have overridden it */
  storedAfterWrite: null as number | null,
  matchedRow: true,
  written: [] as number[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "store_volume_tiers") {
        const b: any = {
          select: () => b,
          eq: () => b,
          then: (r: any) => r({ data: state.tiers, error: state.tiersError }),
        };
        return b;
      }
      if (table === "orders") {
        let written = 0;
        const b: any = {
          update: (patch: any) => {
            written = patch.volume_discount_cents;
            state.written.push(written);
            return b;
          },
          eq: () => b,
          select: () => b,
          maybeSingle: async () => ({
            data: state.matchedRow
              ? {
                  id: "order-1",
                  volume_discount_cents:
                    state.storedAfterWrite === null ? written : state.storedAfterWrite,
                }
              : null,
            error: state.updateError,
          }),
        };
        return b;
      }
      throw new Error(`unexpected table ${table}`);
    },
  },
}));

const JERSEY = {
  product_id: "signal-jersey",
  product_title: "ILWIR Signal Jersey",
  quantity: 3,
  line_cents: 23700, // 3 x RM79.00
};

const TIER_10_AT_3 = { id: "t1", product_id: null, min_qty: 3, discount_pct: 10, active: true };

describe("Journey C: the cart and the order agree on the volume discount", () => {
  beforeEach(() => {
    state.tiers = [TIER_10_AT_3];
    state.tiersError = null;
    state.updateError = null;
    state.storedAfterWrite = null;
    state.matchedRow = true;
    state.written = [];
    vi.resetModules();
  });

  it("the cart and the server read the same function, so they cannot drift", () => {
    // Cart.tsx and both checkout paths all call computeVolumeDiscount. This is
    // the number the customer sees.
    const shown = computeVolumeDiscount([JERSEY] as any, [TIER_10_AT_3] as any);
    expect(shown.discount_cents).toBe(2370); // RM 23.70 off RM 237.00
  });

  it("resolves the same discount server-side from the live tier rows", async () => {
    const { resolveVolumeDiscount } = await import("@/lib/store-volume.server");
    const r = await resolveVolumeDiscount([JERSEY]);
    expect(r.discountCents).toBe(2370);
  });

  it("NEGATIVE CONTROL: qty 2 crosses no tier, so nothing is discounted", async () => {
    const { resolveVolumeDiscount } = await import("@/lib/store-volume.server");
    const r = await resolveVolumeDiscount([
      { ...JERSEY, quantity: 2, line_cents: 15800 },
    ]);
    expect(r.discountCents).toBe(0);
  });

  it("refuses to price the order when the tiers cannot be read", async () => {
    // The cart has already shown a discount computed from these rows. Guessing
    // zero here would silently charge the customer the undiscounted amount.
    state.tiersError = { code: "42501", message: "permission denied" };
    const { resolveVolumeDiscount, MoneyParityError } = await import("@/lib/store-volume.server");
    await expect(resolveVolumeDiscount([JERSEY])).rejects.toBeInstanceOf(MoneyParityError);
  });

  it("writes the discount and confirms it landed", async () => {
    const { persistVolumeDiscount } = await import("@/lib/store-volume.server");
    await persistVolumeDiscount("order-1", 2370);
    expect(state.written).toEqual([2370]);
  });

  it("throws when the write is rejected, instead of charging full price quietly", async () => {
    state.updateError = { code: "42501", message: "new row violates row-level security policy" };
    const { persistVolumeDiscount, MoneyParityError } = await import("@/lib/store-volume.server");
    await expect(persistVolumeDiscount("order-1", 2370)).rejects.toThrow(MoneyParityError);
  });

  it("throws when the write matched no order row", async () => {
    state.matchedRow = false;
    const { persistVolumeDiscount } = await import("@/lib/store-volume.server");
    await expect(persistVolumeDiscount("order-1", 2370)).rejects.toThrow(/matched no order row/);
  });

  it("throws when a trigger overrode the value — an accepted write is not proof", async () => {
    // Exactly the lesson from the webhook: the write was accepted and the row
    // still did not hold what we asked for.
    state.storedAfterWrite = 0;
    const { persistVolumeDiscount } = await import("@/lib/store-volume.server");
    await expect(persistVolumeDiscount("order-1", 2370)).rejects.toThrow(/stored as 0 but 2370/);
  });

  it("does not write at all when there is no discount", async () => {
    const { persistVolumeDiscount } = await import("@/lib/store-volume.server");
    await persistVolumeDiscount("order-1", 0);
    expect(state.written).toEqual([]);
  });
});

describe("both checkout paths apply the tier, and the price escapes the swallowing catch", () => {
  it("guest checkout resolves a volume discount before inserting the order", () => {
    const src = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
    // Before this change the file contained no volume logic whatsoever.
    expect(src).toContain("resolveVolumeDiscount");
    expect(src).toContain("volume_discount_cents");
    // It must land on the insert, not a follow-up update that can fail alone.
    const insertAt = src.indexOf('.from("orders")');
    const resolveAt = src.indexOf("resolveVolumeDiscount(volumeLines)");
    expect(resolveAt).toBeGreaterThan(-1);
    expect(resolveAt).toBeLessThan(insertAt);
  });

  it("signed-in checkout persists the price OUTSIDE the offers try/catch", () => {
    const src = readFileSync("src/lib/orders.functions.ts", "utf8");
    expect(src).not.toMatch(/\.update\(\{ volume_discount_cents/);
    const catchAt = src.indexOf("[STORE PASS H] applying offers failed");
    const persistAt = src.indexOf("persistVolumeDiscount(order.id");
    expect(catchAt).toBeGreaterThan(-1);
    expect(persistAt).toBeGreaterThan(catchAt);
  });
});
