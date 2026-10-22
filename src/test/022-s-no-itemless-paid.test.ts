/**
 * T015 — PD D3-F8: "12 sandbox orders with paid totals and no items".
 *
 * The task says "a guard in the order creation path". The real creation path
 * already refuses an empty basket — `resolveCommerceQuote` throws
 * `QUOTE_INVALID_LINES` for zero items, so `createQuotedOrder` cannot write an
 * empty order; and both the fulfilment mutation and the HitPay simulator refuse
 * the `paid` transition outright. The path that could still settle an empty
 * basket is the **sandbox** one: `simulatePreviewPayment` flipped a
 * `preview_orders` row to `paid` without ever looking at
 * `preview_order_items`. That is a sandbox order with a paid total and no
 * lines, which is exactly what the finding describes.
 *
 * The decision is a pure function so it can be asserted directly; the handler
 * wiring is pinned separately, because a guard that is never called is not a
 * guard.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { previewSettlementRefusal } from "@/lib/store-preview.functions";

function readCode(rel: string): string {
  const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("T015 — a sandbox order with no items is never settled as paid", () => {
  it("refuses to settle an empty preview order as paid", () => {
    const refusal = previewSettlementRefusal("pending", 0, "success");
    expect(refusal, "an empty basket must not become a paid order").not.toBeNull();
    expect(refusal).toContain("PREVIEW_ORDER_HAS_NO_ITEMS");
  });

  it("settles a preview order that has items", () => {
    expect(previewSettlementRefusal("pending", 1, "success")).toBeNull();
    expect(previewSettlementRefusal("pending", 7, "success")).toBeNull();
  });

  it("does not block a failed outcome — a failure has nothing to misreport", () => {
    expect(previewSettlementRefusal("pending", 0, "failure")).toBeNull();
  });

  it("stays idempotent for an order that is already settled", () => {
    expect(previewSettlementRefusal("paid", 0, "success")).toBeNull();
    expect(previewSettlementRefusal("failed", 0, "success")).toBeNull();
  });

  it("the handler actually calls the guard before writing the paid status", () => {
    const code = readCode("src/lib/store-preview.functions.ts");
    const start = code.indexOf("export const simulatePreviewPayment");
    expect(start, "simulatePreviewPayment must still exist").toBeGreaterThan(-1);
    const nextExport = code.indexOf("export const", start + 10);
    const handler = code.slice(start, nextExport === -1 ? undefined : nextExport);

    // It must count the lines…
    expect(handler).toContain("preview_order_items");
    // …ask the guard…
    expect(handler).toContain("previewSettlementRefusal(");
    // …and throw before the status write when the guard objects. `payment_outcome`
    // appears only in the update payload, so it marks the write precisely.
    const guardAt = handler.indexOf("previewSettlementRefusal(");
    const updateAt = handler.indexOf("payment_outcome");
    expect(guardAt).toBeGreaterThan(-1);
    expect(updateAt).toBeGreaterThan(-1);
    expect(guardAt, "the guard must run before the status write").toBeLessThan(updateAt);
  });
});
