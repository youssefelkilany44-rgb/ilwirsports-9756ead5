import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import {
  recapIndexDecision,
  recapAggregateRating,
  recapSportsEventJsonLd,
  RECAP_MIN_VERIFIED_REVIEWS,
  RECAP_MIN_WRITEUP_WORDS,
} from "@/lib/recap-seo";

/**
 * T144 — the premium recap page.
 *
 * The interesting part is the **index/noindex rule**, because it is the one
 * place in the product where a thin page is worse than no page. A recap with
 * two reviews and no write-up is a private artefact; letting it into the index
 * would put a near-empty page in front of a search engine and, worse, in
 * front of someone looking for a real session write-up.
 *
 * So a recap is indexable only when it has earned it:
 *
 *  - at least 3 visible, consented, **verified** reviews, or
 *  - a real write-up (≥150 words) **and** at least one photo.
 *
 * The aggregate rating is computed from verified reviews only. A rating built
 * from guests or members is not a rating of the session, and schema.org will
 * happily publish it — which is exactly how a four-star badge ends up on a
 * session nobody attended.
 */
describe("T144 recap indexability", () => {
  const base = { verifiedReviews: 0, writeUpWords: 0, photos: 0 };

  it("is indexable once it has enough verified reviews", () => {
    const d = recapIndexDecision({ ...base, verifiedReviews: RECAP_MIN_VERIFIED_REVIEWS });
    expect(d.indexable).toBe(true);
    expect(d.reason).toBe("enough_reviews");
  });

  it("is indexable with a real write-up and at least one photo", () => {
    const d = recapIndexDecision({
      ...base,
      writeUpWords: RECAP_MIN_WRITEUP_WORDS,
      photos: 1,
    });
    expect(d.indexable).toBe(true);
    expect(d.reason).toBe("write_up_with_photo");
  });

  it("is not indexable with a write-up but no photo", () => {
    const d = recapIndexDecision({ ...base, writeUpWords: 400, photos: 0 });
    expect(d.indexable).toBe(false);
    expect(d.reason).toBe("too_thin");
  });

  it("is not indexable with a photo but no write-up", () => {
    const d = recapIndexDecision({ ...base, writeUpWords: 12, photos: 4 });
    expect(d.indexable).toBe(false);
  });

  it("is not indexable one word short of the write-up threshold", () => {
    const d = recapIndexDecision({
      ...base,
      writeUpWords: RECAP_MIN_WRITEUP_WORDS - 1,
      photos: 1,
    });
    expect(d.indexable).toBe(false);
  });

  it("is not indexable for an empty recap", () => {
    expect(recapIndexDecision(base).indexable).toBe(false);
  });
});

describe("T144 aggregate rating is verified-only", () => {
  const verified = (stars: number) => ({ stars, reviewerKind: "verified" as const });
  const member = (stars: number) => ({ stars, reviewerKind: "member" as const });
  const guest = (stars: number) => ({ stars, reviewerKind: "guest" as const });

  it("averages only the verified reviews", () => {
    const rating = recapAggregateRating([verified(5), verified(4), member(1), guest(1)]);
    expect(rating).not.toBeNull();
    expect(rating!.reviewCount).toBe(2);
    expect(rating!.ratingValue).toBe(4.5);
    expect(rating!.bestRating).toBe(5);
    expect(rating!.worstRating).toBe(1);
  });

  it("returns nothing when no review is verified", () => {
    // schema.org forbids an aggregateRating with no reviews; emitting one
    // anyway would be a rich-result rejection and, worse, a lie.
    expect(recapAggregateRating([member(5), guest(5)])).toBeNull();
    expect(recapAggregateRating([])).toBeNull();
  });

  it("rounds a repeating average to two decimals", () => {
    const rating = recapAggregateRating([verified(5), verified(4), verified(4)]);
    expect(rating!.ratingValue).toBe(4.33);
  });
});

describe("T144 SportsEvent structured data", () => {
  const event = {
    name: "Saturday football",
    startDate: "2026-10-22T09:00:00.000Z",
    endDate: "2026-10-22T11:00:00.000Z",
    url: "https://ilwirsports.app/sessions/abc/recap",
    venueName: "RSX Courts",
    city: "Kuala Lumpur",
    reviewCount: 4,
    ratingValue: 4.5,
  };

  it("is a SportsEvent", () => {
    const ld = recapSportsEventJsonLd(event) as any;
    expect(ld["@type"]).toBe("SportsEvent");
  });

  it("carries the aggregate rating when there is one", () => {
    const ld = recapSportsEventJsonLd(event) as any;
    expect(ld.aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.5,
      reviewCount: 4,
      bestRating: 5,
      worstRating: 1,
    });
  });

  it("omits aggregateRating entirely when there are no verified reviews", () => {
    const ld = recapSportsEventJsonLd({ ...event, reviewCount: 0, ratingValue: 0 }) as any;
    expect("aggregateRating" in ld).toBe(false);
  });

  it("names the venue and the location", () => {
    const ld = recapSportsEventJsonLd(event) as any;
    expect(ld.location?.name).toBe("RSX Courts");
    expect(ld.location?.address?.addressLocality).toBe("Kuala Lumpur");
  });
});

describe("T144 the recap route uses the rule", () => {
  const route = readFileSync(
    resolvePath(process.cwd(), "src/routes/sessions_.$sessionId.recap.tsx"),
    "utf8",
  );

  it("imports the decision and the structured-data builder", () => {
    expect(route).toContain("recapIndexDecision");
    expect(route).toContain("recapSportsEventJsonLd");
  });

  it("sets robots from the decision, not from a constant", () => {
    // The loaded case must derive its robots value from the decision. A
    // hard-coded noindex would make the threshold meaningless, and a
    // hard-coded index would publish every thin recap.
    expect(route).toContain("recapRobots(loaderData.decision)");
    expect(route).toContain('name: "robots"');
  });

  it("only hard-codes noindex for a recap that does not exist", () => {
    // The fallback branch (no loaderData) may say noindex outright —
    // there is no recap to earn an index.
    const hardCoded = /name:\s*"robots",\s*content:\s*"noindex,nofollow"/g;
    const matches = route.match(hardCoded) ?? [];
    expect(matches.length).toBeLessThanOrEqual(1);
  });

  it("offers the Turn into article action", () => {
    expect(route.toLowerCase()).toContain("turn into article");
  });
});
