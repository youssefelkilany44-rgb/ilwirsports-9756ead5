import { describe, expect, it } from "vitest";
import { buildStoreBrainDrafts, type StoreBrainDraftInput } from "@/lib/store-brain-drafts";

const sample: StoreBrainDraftInput = {
  windowStart: "2026-11-16T00:00:00.000Z",
  windowEnd: "2026-11-23T00:00:00.000Z",
  views: 2,
  addToCart: 0,
  checkoutStarts: 0,
  paidOrders: 0,
  topWishlisted: null,
  feedSkippedSample: 0,
  feedAvailable: false,
};

describe("Spec 037-A12 evidence-backed Store Brain draft boundary", () => {
  it("does not invent three campaigns when no source evidence exists", () => {
    expect(buildStoreBrainDrafts(sample)).toEqual([]);
  });

  it("supports source-backed wishlist interest without claiming purchased units", () => {
    const rows = buildStoreBrainDrafts({
      ...sample,
      topWishlisted: { title: "ILWIR jersey", saves: 4 },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].evidence.source).toBe("wishlists");
    expect(rows[0].reason).toContain("not purchases");
    expect(rows[0].approvalState).toBe("draft");
  });

  it("avoids inventing a checkout-failure diagnosis or expected lift", () => {
    const rows = buildStoreBrainDrafts({ ...sample, checkoutStarts: 5 });
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toContain("not joined shopper journeys");
    expect(rows[0].expectedImpact).toContain("No improvement estimate");
    expect(rows[0].proposedAction).toContain("signed provider");
  });

  it("does not mistake unavailable local feed for provider approval", () => {
    expect(buildStoreBrainDrafts({ ...sample, feedSkippedSample: 5, feedAvailable: false })).toEqual([]);
    const rows = buildStoreBrainDrafts({ ...sample, feedSkippedSample: 5, feedAvailable: true });
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toContain("does not prove rejection");
  });

  it("requires date range, action, risk, measurement, rollback and draft-only status on every recommendation", () => {
    const rows = buildStoreBrainDrafts({
      ...sample,
      topWishlisted: { title: "Jersey", saves: 7 },
      checkoutStarts: 7,
      feedSkippedSample: 2,
      feedAvailable: true,
    });
    expect(rows).toHaveLength(3);
    for (const x of rows) {
      expect(x.evidence.windowStart).toBe(sample.windowStart);
      expect(x.evidence.windowEnd).toBe(sample.windowEnd);
      expect(x.evidence.source).toBeTruthy();
      expect(x.proposedAction).toBeTruthy();
      expect(x.measurement).toBeTruthy();
      expect(x.rollbackPlan).toBeTruthy();
      expect(x.approvalState).toBe("draft");
      expect(["low", "medium", "high"]).toContain(x.risk);
      expect(x.expectedImpact).not.toMatch(/[+]10.?20%|15.?30%|30% of started/i);
    }
  });
});
