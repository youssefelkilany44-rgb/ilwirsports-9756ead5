// Owner decision (2026-10-20): a payer's OCR verdict is never clean. The database sets
// manual_review_status to needs_review for a payer's done verdict, and the receipt badge
// must then read NEEDS REVIEW, never VERIFIED. getAiBadge checks needs_review before the
// VERIFIED branch; these rows pin that for a payer-style scan and for a host's clean scan.
import { describe, expect, it } from "vitest";
import { getAiBadge } from "@/components/sessions/ReceiptModal";

describe("receipt badge — a payer-triggered scan never reads VERIFIED", () => {
  it("a done verdict that the database flagged needs_review shows NEEDS REVIEW", () => {
    expect(
      getAiBadge({ receipt_ocr_status: "done", receipt_flags: { suspicious: false }, manual_review_status: "needs_review" }),
    ).toBe("NEEDS REVIEW");
  });

  it("a host's clean verdict (manual_review_status none) still shows VERIFIED", () => {
    expect(
      getAiBadge({ receipt_ocr_status: "done", receipt_flags: { suspicious: false }, manual_review_status: "none" }),
    ).toBe("VERIFIED");
  });

  it("negative control: a flagged verdict is not VERIFIED even when the scan itself reports no problem", () => {
    const badge = getAiBadge({
      receipt_ocr_status: "done",
      receipt_flags: { suspicious: false, low_quality: false },
      manual_review_status: "needs_review",
    });
    expect(badge).not.toBe("VERIFIED");
  });
});
