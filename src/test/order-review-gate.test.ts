import { describe, expect, it } from "vitest";
import { isOrderReviewable, parseReviewRating } from "@/lib/store/order-review-gate";

describe("order review gate", () => {
  it("hides the review button until delivered for shipped goods", () => {
    for (const status of ["pending", "pending_review", "paid", "packed", "shipped", "cancelled", "refunded"]) {
      expect(isOrderReviewable({ status, needsShipping: true })).toBe(false);
    }
    expect(isOrderReviewable({ status: "delivered", needsShipping: true })).toBe(true);
  });
  it("lets a paid digital-only or free order review (no courier step)", () => {
    expect(isOrderReviewable({ status: "paid", hasDownload: true, needsShipping: false })).toBe(true);
    expect(isOrderReviewable({ status: "paid", isFree: true })).toBe(true);
  });
  it("does not let a paid mixed (download + parcel) order review early", () => {
    expect(isOrderReviewable({ status: "paid", hasDownload: true, needsShipping: true })).toBe(false);
  });
  it("does not let a paid physical order with unknown lines review early", () => {
    expect(isOrderReviewable({ status: "paid" })).toBe(false);
  });
  it("does not open digital review on pending or packed", () => {
    expect(isOrderReviewable({ status: "pending", hasDownload: true })).toBe(false);
    expect(isOrderReviewable({ status: "packed", hasDownload: true })).toBe(false);
  });
  it("parses rating deep links strictly", () => {
    expect(parseReviewRating("5")).toBe(5);
    expect(parseReviewRating("1")).toBe(1);
    for (const bad of ["0", "6", "3.5", "abc", "", null, undefined, "03"]) expect(parseReviewRating(bad as any)).toBeNull();
  });
});
