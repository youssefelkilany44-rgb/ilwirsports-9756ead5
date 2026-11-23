import { describe, expect, it } from "vitest";
import {
  selectMerchantOrderPage,
  type MerchantOrderCandidate,
} from "@/lib/store/merchant-order-page";

const orders: MerchantOrderCandidate[] = Array.from({ length: 125 }, (_, i) => ({
  id: `order-${String(i).padStart(3, "0")}`,
  created_at: "2026-11-24T08:00:00Z",
  status: i % 3 === 0 ? "paid" : i % 3 === 1 ? "pending_review" : "refunded",
  payment_mode: i % 2 === 0 ? "live" : "sandbox",
  shipping_name: i === 99 ? "Special Customer" : `Customer ${i}`,
  guest_email: i === 120 ? "unique@example.test" : null,
  order_items: i % 4 === 0 ? [{ id: "merch", variant_id: "variant-m" }] : [],
  commerce_quote:
    i % 4 === 0 ? { lines: [{ variant_id: "variant-m", product_kind: "physical" }] } : null,
  order_entitlements: i % 4 === 1 ? [{ id: "comp" }] : i % 4 === 2 ? [{ id: "comp" }] : [],
}));
const all = { category: "all", paymentMode: "all", action: "all", offset: 0, limit: 50 } as const;
describe("Spec037 A16 server-wide filters and truthful pagination", () => {
  it("paginates after filtering all rows, never just the first 50", () => {
    const first = selectMerchantOrderPage(orders, all);
    const second = selectMerchantOrderPage(orders, { ...all, offset: 50 });
    const third = selectMerchantOrderPage(orders, { ...all, offset: 100 });
    expect(first.total).toBe(125);
    expect(first.ids).toHaveLength(50);
    expect(second.ids).toHaveLength(50);
    expect(third.ids).toHaveLength(25);
    expect(new Set([...first.ids, ...second.ids, ...third.ids]).size).toBe(125);
  });
  it("finds a customer beyond the first page", () => {
    expect(
      selectMerchantOrderPage(orders, { ...all, search: "unique@example.test" }),
    ).toMatchObject({
      total: 1,
      ids: ["order-120"],
    });
    expect(selectMerchantOrderPage(orders, { ...all, search: "Special Customer" }).ids).toEqual([
      "order-099",
    ]);
  });
  it("classifies competition and mixed baskets by actual item/entitlement joins", () => {
    const filtered = selectMerchantOrderPage(orders, { ...all, category: "competition" });
    expect(filtered.total).toBe(62);
    expect(filtered.ids).toContain("order-121");
    expect(
      selectMerchantOrderPage(
        [
          {
            ...orders[0],
            id: "mixed",
            order_items: [{ id: "i" }],
            order_entitlements: [{ id: "e" }],
          },
        ],
        { ...all, category: "mixed" },
      ).ids,
    ).toEqual(["mixed"]);
  });
  it("returns exact counts for statuses within the other selected facets", () => {
    const result = selectMerchantOrderPage(orders, { ...all, paymentMode: "live", status: "paid" });
    expect(result.total).toBe(21);
    expect(result.status_counts.all).toBe(63);
    expect(result.status_counts.paid).toBe(21);
    expect(result.status_counts.pending_review).toBe(21);
  });
  it("keeps no-parcel competition out of physical review", () => {
    const filtered = selectMerchantOrderPage(orders, { ...all, action: "parcel_review" });
    expect(filtered.ids.every((id) => Number(id.slice(-3)) % 4 === 0)).toBe(true);
  });
  it("fails closed instead of displaying a partial count", () => {
    expect(() => selectMerchantOrderPage(orders.slice(0, 50), all, false)).toThrow(
      /safe read limit/i,
    );
  });
  it("sorts equal timestamps by a stable ID tiebreaker", () => {
    const first = selectMerchantOrderPage(orders.slice().reverse(), {
      ...all,
      offset: 0,
      limit: 3,
    });
    expect(first.ids).toEqual(["order-124", "order-123", "order-122"]);
  });
  it("applies status filtering after generating scoped tab counts", () => {
    const filtered = selectMerchantOrderPage(orders, {
      ...all,
      category: "competition",
      status: "refunded",
    });
    expect(filtered.total).toBe(filtered.ids.length);
    expect(filtered.status_counts.all).toBe(62);
    expect(filtered.status_counts.refunded).toBe(filtered.total);
  });
});
