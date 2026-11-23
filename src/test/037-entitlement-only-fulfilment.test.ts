import { describe, expect, it } from "vitest";
import {
  entitlementOnlyFulfilmentRefusal,
  isPhysicalFulfilmentAction,
  ENTITLEMENT_ONLY_FULFILMENT_MESSAGE,
} from "@/lib/store/order-entitlement-fulfilment.server";

function fakeDb(rows: unknown, error: unknown = null) {
  const calls: string[] = [];
  const db = {
    from: (table: string) => {
      calls.push(table);
      return {
        select: () => ({
          eq: async () => ({ data: rows, error }),
        }),
      };
    },
  };
  return { db, calls };
}

describe("Spec 037 competition orders are not store parcels", () => {
  it("rejects an entitlement-only Flex League receipt", async () => {
    const { db, calls } = fakeDb([{ id: "ent1", kind: "flex_entry" }]);
    const refused = await entitlementOnlyFulfilmentRefusal(db, "flex-order");
    expect(refused).toMatchObject({ code: "entitlement_only_not_shippable" });
    expect(refused?.message).toBe(ENTITLEMENT_ONLY_FULFILMENT_MESSAGE);
    expect(calls).toEqual(["order_entitlements"]);
  });

  it("rejects mixed baskets regardless of their physical line items", async () => {
    const { db } = fakeDb([{ id: "ent2", kind: "league_entry" }]);
    await expect(entitlementOnlyFulfilmentRefusal(db, "mixed-physical")).resolves.toMatchObject({
      code: "entitlement_only_not_shippable",
    });
  });

  it("permits a verified ordinary merchandise order without competition entitlements", async () => {
    const { db } = fakeDb([]);
    await expect(entitlementOnlyFulfilmentRefusal(db, "jersey-order")).resolves.toBeNull();
  });

  it("keeps unclassified historical orders reviewable without a false refusal", async () => {
    const { db } = fakeDb([]);
    await expect(entitlementOnlyFulfilmentRefusal(db, "legacy-unknown")).resolves.toBeNull();
  });

  it("fails closed on entitlement read errors without any status update", async () => {
    const { db } = fakeDb([], { message: "read failed" });
    await expect(entitlementOnlyFulfilmentRefusal(db, "order")).rejects.toThrow(/classification_unavailable/);
  });

  it("fails closed on malformed or missing entitlement query data", async () => {
    for (const data of [null, {}, "not an array"]) {
      const { db } = fakeDb(data);
      await expect(entitlementOnlyFulfilmentRefusal(db, "order")).rejects.toThrow(/classification_unavailable/);
    }
  });

  it("recognizes status transitions and tracking updates, not reversals", () => {
    for (const status of ["packed", "shipped", "delivered"]) {
      expect(isPhysicalFulfilmentAction({ status })).toBe(true);
    }
    for (const status of ["paid", "cancelled", "refunded", "refund_requested", "abandoned"]) {
      expect(isPhysicalFulfilmentAction({ status })).toBe(false);
    }
    expect(isPhysicalFulfilmentAction({ carrier: "Pos Laju" })).toBe(true);
    expect(isPhysicalFulfilmentAction({ tracking_number: "ABC" })).toBe(true);
    expect(isPhysicalFulfilmentAction({ tracking_url: "https://courier.invalid" })).toBe(true);
  });
});
