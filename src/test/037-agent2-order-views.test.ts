import { describe, expect, it } from "vitest";
import {
  applyMerchantOrderFilters,
  EMPTY_MERCHANT_ORDER_FILTERS,
  parseSavedMerchantOrderViews,
} from "@/lib/store/merchant-order-views";

const rows = [
  {
    id: "merch-sandbox",
    business_domain: "store_product",
    payment_mode: "sandbox",
    status: "paid",
    order_items: [{ id: "line-m", variant_id: "variant-m" }],
    commerce_quote: { lines: [{ variant_id: "variant-m", product_kind: "physical" }] },
  },
  { id: "league-sandbox", business_domain: "competition", payment_mode: "sandbox", status: "paid" },
  {
    id: "live-pending",
    business_domain: "store_product",
    payment_mode: "live",
    status: "pending_review",
  },
  { id: "refund", business_domain: "mixed", payment_mode: "live", status: "refund_requested" },
  { id: "unknown", business_domain: "unclassified", payment_mode: null, status: "paid" },
];

describe("Spec037 A16 server-truth order page refinements", () => {
  it("does not change the server order rows with no refinements", () => {
    expect(applyMerchantOrderFilters(rows, EMPTY_MERCHANT_ORDER_FILTERS)).toEqual(rows);
  });

  it("distinguishes competition and sandbox without guessing from names", () => {
    expect(
      applyMerchantOrderFilters(rows, {
        category: "competition",
        paymentMode: "sandbox",
        action: "all",
      }).map((r) => r.id),
    ).toEqual(["league-sandbox"]);
    expect(
      applyMerchantOrderFilters(rows, {
        category: "unclassified",
        paymentMode: "unknown",
        action: "all",
      }).map((r) => r.id),
    ).toEqual(["unknown"]);
  });

  it("never puts entitlement-only rows in the parcel review bucket", () => {
    expect(
      applyMerchantOrderFilters(rows, {
        category: "all",
        paymentMode: "all",
        action: "parcel_review",
      }).map((r) => r.id),
    ).toEqual(["merch-sandbox"]);
  });

  it("preserves payment and refund review categories", () => {
    expect(
      applyMerchantOrderFilters(rows, {
        category: "all",
        paymentMode: "all",
        action: "payment_review",
      }).map((r) => r.id),
    ).toEqual(["live-pending"]);
    expect(
      applyMerchantOrderFilters(rows, {
        category: "all",
        paymentMode: "all",
        action: "refund_review",
      }).map((r) => r.id),
    ).toEqual(["refund"]);
  });

  it("stores filter preferences only; rejects invalid and malformed rows", () => {
    const preferences = [
      {
        id: "view-one",
        name: "Sandbox checks",
        status: "paid",
        category: "all",
        paymentMode: "sandbox",
        action: "all",
      },
    ];
    expect(parseSavedMerchantOrderViews(JSON.stringify(preferences))).toEqual(preferences);
    expect(parseSavedMerchantOrderViews("not-json")).toEqual([]);
    expect(
      parseSavedMerchantOrderViews(JSON.stringify([{ ...preferences[0], paymentMode: "paid" }])),
    ).toEqual([]);
    expect(parseSavedMerchantOrderViews(JSON.stringify([{ ...preferences[0], name: "" }]))).toEqual(
      [],
    );
    expect(
      parseSavedMerchantOrderViews(
        JSON.stringify([
          {
            ...preferences[0],
            fromDate: "2026-11-01",
            throughDate: "2026-11-24",
          },
        ]),
      )[0],
    ).toMatchObject({ fromDate: "2026-11-01", throughDate: "2026-11-24" });
    expect(
      parseSavedMerchantOrderViews(
        JSON.stringify([
          {
            ...preferences[0],
            fromDate: "2026-11-25",
            throughDate: "2026-11-24",
          },
        ]),
      ),
    ).toEqual([]);
    expect(
      parseSavedMerchantOrderViews(
        JSON.stringify([
          {
            ...preferences[0],
            fromDate: "not-a-date",
          },
        ]),
      ),
    ).toEqual([]);
  });
});
