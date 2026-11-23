import { describe, expect, it } from "vitest";
import {
  entitlementOnlyFulfilmentRefusal,
  isPhysicalFulfilmentAction,
  ENTITLEMENT_ONLY_FULFILMENT_MESSAGE,
} from "@/lib/store/order-entitlement-fulfilment.server";

function fakeDb(options: {
  items?: unknown;
  entitlements?: unknown;
  variants?: unknown;
  failedTable?: string;
} = {}) {
  const reads: string[] = [];
  const db = {
    from: (table: string) => ({
      select: () => ({
        eq: () => Promise.resolve({
          data: table === "order_items" ? (options.items ?? []) : (options.entitlements ?? []),
          error: options.failedTable === table ? { message: "simulated read error" } : null,
        }),
        in: async () => {
          reads.push(table);
          return {
            data: options.variants ?? [],
            error: options.failedTable === table ? { message: "simulated read error" } : null,
          };
        },
      }),
    }),
  };
  // Preserve reads for each table without requiring a DB.
  return {
    db: {
      from: (table: string) => {
        reads.push(table);
        return db.from(table);
      },
    },
    reads,
  };
}

describe("Spec 037 physical-fulfillment boundary for competition purchases", () => {
  it("refuses an entitlement-only Flex League order without mutating anything", async () => {
    const { db, reads } = fakeDb({ items: [], entitlements: [{ id: "e1", kind: "flex_entry" }] });
    const refused = await entitlementOnlyFulfilmentRefusal(db, "order-flex");
    expect(refused).toMatchObject({ code: "entitlement_only_not_shippable" });
    expect(refused?.message).toBe(ENTITLEMENT_ONLY_FULFILMENT_MESSAGE);
    expect(reads).toEqual(["order_items", "order_entitlements"]);
  });

  it("allows real merchandise with no competition entitlement", async () => {
    const { db, reads } = fakeDb({ items: [{ id: "i1", variant_id: "v1" }], entitlements: [] });
    expect(await entitlementOnlyFulfilmentRefusal(db, "merchandise")).toBeNull();
    expect(reads).toEqual(["order_items", "order_entitlements"]);
  });

  it("allows a mixed purchase only when a physical variant is verified", async () => {
    const { db } = fakeDb({
      items: [{ id: "i1", variant_id: "v-jersey" }],
      entitlements: [{ id: "e1", kind: "flex_entry" }],
      variants: [{ id: "v-jersey", products: { product_kind: "physical" } }],
    });
    expect(await entitlementOnlyFulfilmentRefusal(db, "mixed-physical")).toBeNull();
  });

  it("refuses mixed competition purchases with only digital/XP/fee lines", async () => {
    const { db } = fakeDb({
      items: [{ id: "i1", variant_id: "v-xp" }],
      entitlements: [{ id: "e1", kind: "flex_entry" }],
      variants: [{ id: "v-xp", products: { product_kind: "power_up" } }],
    });
    expect(await entitlementOnlyFulfilmentRefusal(db, "mixed-digital")).toMatchObject({
      code: "entitlement_only_not_shippable",
    });
  });

  it("refuses unresolved or missing variants on mixed purchases", async () => {
    const { db } = fakeDb({
      items: [{ id: "i1", variant_id: "missing" }],
      entitlements: [{ id: "e1", kind: "flex_entry" }],
    });
    await expect(entitlementOnlyFulfilmentRefusal(db, "mixed-missing")).rejects.toThrow("classification_unavailable");
  });

  it("keeps ambiguous historical orders eligible for manual reconciliation", async () => {
    const { db } = fakeDb({ items: [], entitlements: [] });
    expect(await entitlementOnlyFulfilmentRefusal(db, "legacy")).toBeNull();
  });

  it("fails closed when product items or entitlements cannot be read", async () => {
    for (const failedTable of ["order_items", "order_entitlements"]) {
      const { db } = fakeDb({ failedTable });
      await expect(entitlementOnlyFulfilmentRefusal(db, "x")).rejects.toThrow("classification_unavailable");
    }
  });

  it("fails closed for malformed DB reads", async () => {
    const { db } = fakeDb({ items: "malformed" });
    await expect(entitlementOnlyFulfilmentRefusal(db, "x")).rejects.toThrow("classification_unavailable");
  });

  it("recognizes only physical transitions and tracking updates", () => {
    for (const status of ["packed", "shipped", "delivered"]) {
      expect(isPhysicalFulfilmentAction({ status })).toBe(true);
    }
    for (const status of ["paid", "cancelled", "refunded", "refund_requested", "abandoned"]) {
      expect(isPhysicalFulfilmentAction({ status })).toBe(false);
    }
    expect(isPhysicalFulfilmentAction({ status: "paid", tracking_number: "TRACK" })).toBe(true);
    expect(isPhysicalFulfilmentAction({ status: "paid", carrier: "J&T" })).toBe(true);
  });
});
