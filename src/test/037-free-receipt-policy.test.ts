import { describe, expect, it } from "vitest";
import { isSimpleFreeDownloadReceipt } from "@/lib/store/order-fulfilment";
const pdf = { product_kind: "power_up", delivery_method: "download" };
describe("free receipt QR policy", () => {
  it("hides only confirmed free download-only orders", () => {
    expect(isSimpleFreeDownloadReceipt(true, [pdf])).toBe(true);
    expect(isSimpleFreeDownloadReceipt(false, [pdf])).toBe(false);
    expect(isSimpleFreeDownloadReceipt(true, [pdf, { product_kind: "physical" }])).toBe(false);
    expect(isSimpleFreeDownloadReceipt(true, [pdf, { delivery_method: "account_unlock" }])).toBe(false);
    expect(isSimpleFreeDownloadReceipt(true, [])).toBe(false);
    expect(isSimpleFreeDownloadReceipt(true, [pdf, { delivery_method: "unknown" }])).toBe(false);
  });
});
