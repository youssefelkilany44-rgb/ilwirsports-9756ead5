/**
 * 022 / lane RV / Phase C W3a — recap structured rating and shared helpers (M1 + minors).
 *
 * Proves:
 * - aggregateRating is emitted only when the recap is indexable AND has verified reviews;
 * - a noindex recap never carries a rating, even with reviews;
 * - one aggregate-rating implementation and one word counter are shared.
 */
import { describe, expect, it } from "vitest";
import {
  computeVerifiedAggregateRating as seoAggregate,
  countRecapWords,
  recapAggregateRating,
  recapSportsEventJsonLd,
  recapStructuredRating,
  type RecapIndexDecision,
} from "@/lib/recap-seo";
import { computeVerifiedAggregateRating } from "@/lib/session-reviews.functions";
import { countRecapWords as autoCountRecapWords } from "@/lib/recap-auto.server";

const INDEXABLE: RecapIndexDecision = { indexable: true, reason: "enough_reviews" };
const THIN: RecapIndexDecision = { indexable: false, reason: "too_thin" };

describe("M1 structured rating is gated by the index decision", () => {
  const verified = [{ stars: 5 }, { stars: 4 }];

  it("emits the rating for an indexable recap with verified reviews", () => {
    expect(recapStructuredRating(INDEXABLE, verified)).toEqual({
      reviewCount: 2,
      ratingValue: 4.5,
      bestRating: 5,
      worstRating: 1,
    });
  });

  it("emits nothing for a noindex recap, even with verified reviews", () => {
    expect(recapStructuredRating(THIN, verified)).toBeNull();
  });

  it("emits nothing for an indexable recap whose reviews are all member or guest", () => {
    expect(
      recapStructuredRating(INDEXABLE, [
        { stars: 5, reviewerKind: "member" },
        { stars: 1, reviewerKind: "guest" },
      ]),
    ).toBeNull();
  });

  it("produces no aggregateRating node in the JSON-LD when the rating is null", () => {
    const ld = recapSportsEventJsonLd({
      name: "KL Futsal",
      startDate: null,
      endDate: null,
      url: "https://ilwirsports.app/sessions/x/recap",
      reviewCount: 0,
      ratingValue: 0,
    });
    expect(ld).not.toHaveProperty("aggregateRating");
  });
});

describe("one aggregate-rating implementation", () => {
  it("recapAggregateRating and computeVerifiedAggregateRating agree on the verified average", () => {
    const reviews = [{ stars: 5 }, { stars: 4 }, { stars: 4 }];
    const recap = recapAggregateRating(reviews);
    const shared = seoAggregate(
      reviews.map((r) => ({
        stars: r.stars,
        status: "visible",
        consent_public: true,
        verified_attendance: true,
        reviewer_kind: "verified",
      })),
    );
    expect(recap?.ratingValue).toBe(shared.ratingValue);
    expect(recap?.reviewCount).toBe(shared.reviewCount);
  });

  it("the session-reviews module re-exports the same function", () => {
    expect(computeVerifiedAggregateRating).toBe(seoAggregate);
  });
});

describe("one word counter", () => {
  it("counts words the same way from the auto-recap module and the SEO module", () => {
    const text = "  one two   three\nfour ";
    expect(countRecapWords(text)).toBe(4);
    expect(autoCountRecapWords(text)).toBe(4);
    expect(countRecapWords("   ")).toBe(0);
    expect(countRecapWords(null)).toBe(0);
  });
});
