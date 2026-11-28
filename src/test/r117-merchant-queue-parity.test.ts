import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MERCHANT_ATTENTION_STATUSES } from "@/lib/store/merchant-work-queue";

describe("R117 merchant work count parity", () => {
  it("keeps packed orders in the shared action vocabulary", () => {
    expect(MERCHANT_ATTENTION_STATUSES).toContain("packed");
  });
  it("uses the same authorized global work count in admin and storefront", () => {
    const page = readFileSync("src/routes/admin.orders.tsx", "utf8");
    expect(page).toContain("useMerchantStoreShortcut()");
    expect(page).toContain("live/free store orders need attention across all pages");
    expect(page).toContain("MERCHANT_ATTENTION_STATUSES");
    expect(page).toContain("physical orders on this page need action");
    expect(page).not.toContain('const NEEDS_ACTION = new Set(["paid", "pending_review", "refund_requested"])');
  });
});
