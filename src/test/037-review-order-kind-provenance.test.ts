import { describe, expect, it, vi } from "vitest";
import { attachVerifiedOrderItemKinds } from "@/lib/store/merchant-order-line-kinds.server";
import { merchantOrderPresentationKind } from "@/lib/store/merchant-order-presentation";

function dbWith(rows: any[], error: unknown = null) {
  const calls: string[][] = [];
  const db: any = { from: (table: string) => {
    expect(table).toBe("product_variants");
    return { select: (fields: string) => {
      expect(fields).toBe("id, products:product_id(product_kind)");
      return { in: async (_key: string, ids: string[]) => {
        calls.push(ids);
        return { data: rows.filter((r) => ids.includes(r.id)), error };
      } };
    } };
  } };
  return { db, calls };
}

describe("Spec037 review P2 order list kind provenance", () => {
  it("rehydrates physical order items and restores verified parcel visibility", async () => {
    const orders: any[] = [
      { business_domain: "store_product", order_items: [{ variant_id: "v-physical" }] },
      { business_domain: "store_product", order_items: [{ variant_id: "v-digital" }] },
      { business_domain: "competition", order_items: [], order_entitlements: [{kind:"flex_entry"}] },
    ];
    const { db, calls } = dbWith([
      { id: "v-physical", products: { product_kind: "physical" } },
      { id: "v-digital", products: { product_kind: "digital_download" } },
    ]);
    await attachVerifiedOrderItemKinds(orders, db);
    expect(calls).toHaveLength(1);
    expect(orders[0].product_kind_resolution).toBe("verified");
    expect(merchantOrderPresentationKind(orders[0])).toBe("physical");
    expect(merchantOrderPresentationKind(orders[1])).toBe("digital");
    expect(merchantOrderPresentationKind(orders[2])).toBe("competition");
  });
  it("never makes a parcel-ready claim for missing products or mixed lines", async () => {
    const orders: any[] = [
      { business_domain: "store_product", order_items: [{ variant_id: "v-physical" }, { variant_id: "v-missing" }] },
      { business_domain: "mixed", order_items: [{ variant_id: "v-physical" }], order_entitlements: [{kind:"flex_entry"}] },
    ];
    await attachVerifiedOrderItemKinds(orders, dbWith([{id:"v-physical",products:{product_kind:"physical"}}]).db);
    expect(orders[0].product_kind_resolution).toBe("partial");
    expect(merchantOrderPresentationKind(orders[0])).toBe("mixed_products");
    expect(merchantOrderPresentationKind(orders[1])).toBe("competition_mixed");
  });
  it("fails closed on backend join errors rather than guessing a physical parcel", async () => {
    const order: any = { business_domain: "store_product", order_items: [{variant_id:"v-physical"}] };
    await attachVerifiedOrderItemKinds([order], dbWith([], { code:"42501" }).db);
    expect(order.product_kind_resolution).toBe("unavailable");
    expect(merchantOrderPresentationKind(order)).toBe("unclassified");
  });
  it("batches large variant sets without exposing unrelated fields", async () => {
    const orders: any[] = [{business_domain:"store_product",order_items:Array.from({length:205},(_,i)=>({variant_id:"v-"+i}))}];
    const {db,calls} = dbWith(Array.from({length:205},(_,i)=>({id:"v-"+i,products:{product_kind:"physical"}})));
    await attachVerifiedOrderItemKinds(orders,db);
    expect(calls.map((c)=>c.length)).toEqual([100,100,5]);
    expect(orders[0].product_kind_resolution).toBe("verified");
  });
});
