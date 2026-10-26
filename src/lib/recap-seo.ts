/**
 * T144 — the recap page's indexability and structured data.
 *
 * Pure on purpose. The rule "a recap is indexable only when it has earned it"
 * is the sort of thing that gets edited in two places and drifts, so it lives
 * in one place with no I/O, and both the route and the tests read it from
 * there.
 *
 * The thresholds are deliberately conservative. A recap is a page about one
 * session; a thin one in the index is worse for the reader than no page, and
 * worse for the domain than one fewer indexed URL.
 */

/** At least this many visible, consented, VERIFIED reviews to qualify. */
export const RECAP_MIN_VERIFIED_REVIEWS = 3;

/** A write-up must be at least this many words to count as a write-up. */
export const RECAP_MIN_WRITEUP_WORDS = 150;

export type RecapIndexInput = {
  /** Reviews that are visible, consented and from a verified attendee. */
  verifiedReviews: number;
  /** Word count of the recap's own write-up. */
  writeUpWords: number;
  /** Photos attached to the recap. */
  photos: number;
};

export type RecapIndexDecision = {
  indexable: boolean;
  reason: "enough_reviews" | "write_up_with_photo" | "too_thin";
};

export function recapIndexDecision(input: RecapIndexInput): RecapIndexDecision {
  if (input.verifiedReviews >= RECAP_MIN_VERIFIED_REVIEWS) {
    return { indexable: true, reason: "enough_reviews" };
  }
  if (input.writeUpWords >= RECAP_MIN_WRITEUP_WORDS && input.photos >= 1) {
    return { indexable: true, reason: "write_up_with_photo" };
  }
  return { indexable: false, reason: "too_thin" };
}

export type RecapArticleCreationStatus =
  | { article_status: "ready_to_create"; article_status_reason: null }
  | { article_status: "not_yet"; article_status_reason: string };

/** MCP readiness before a session article exists; the recap rule stays the single threshold source. */
export function recapArticleCreationStatus(verifiedReviewCount: number): RecapArticleCreationStatus {
  const count = Number.isFinite(verifiedReviewCount)
    ? Math.max(0, Math.floor(verifiedReviewCount))
    : 0;
  const decision = recapIndexDecision({ verifiedReviews: count, writeUpWords: 0, photos: 0 });
  if (decision.indexable) {
    return { article_status: "ready_to_create", article_status_reason: null };
  }
  return {
    article_status: "not_yet",
    article_status_reason: `needs ${RECAP_MIN_VERIFIED_REVIEWS} public reviews, has ${count}`,
  };
}

/** One word-count rule for every recap write-up (sitemap, page, server payload). */
export function countRecapWords(text?: string | null): number {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export type ReviewerKind = "verified" | "member" | "guest";

export type RatingReview = {
  stars: number;
  /** Present only once T180 lands the reviewer kinds; absent means verified. */
  reviewerKind?: ReviewerKind | null;
};

export type VerifiedAggregateRating = {
  reviewCount: number;
  ratingValue: number | null;
};

/**
 * T180 — Aggregate rating rule: ONLY visible, public-consented, QR-verified
 * (`verified_attendance === true && reviewer_kind === 'verified'`) reviews count.
 * Guest and unverified member reviews never enter `aggregateRating`.
 *
 * This is the single aggregate-rating implementation. `session-reviews.functions`
 * re-exports it and `recapAggregateRating` delegates to it.
 */
export function computeVerifiedAggregateRating(
  reviews: ReadonlyArray<{
    stars: number;
    status?: string | null;
    consent_public?: boolean | null;
    verified_attendance?: boolean | null;
    reviewer_kind?: string | null;
  }>,
): VerifiedAggregateRating {
  const verified = reviews.filter(
    (r) =>
      (r.status ?? "visible") === "visible" &&
      (r.consent_public ?? true) === true &&
      r.verified_attendance === true &&
      (r.reviewer_kind ?? "verified") === "verified" &&
      typeof r.stars === "number" &&
      r.stars >= 1 &&
      r.stars <= 5,
  );
  if (verified.length === 0) {
    return { reviewCount: 0, ratingValue: null };
  }
  const sum = verified.reduce((acc, r) => acc + r.stars, 0);
  return {
    reviewCount: verified.length,
    ratingValue: Number((sum / verified.length).toFixed(2)),
  };
}

/**
 * The recap's aggregate rating in schema.org shape, from verified reviews only.
 *
 * Returns null when there is no verified review. schema.org forbids an
 * aggregateRating with no reviews, and a rating built from guests or members
 * is not a measurement of the session — it is a measurement of who was willing
 * to write without checking in.
 */
export function recapAggregateRating(
  reviews: RatingReview[],
): { reviewCount: number; ratingValue: number; bestRating: number; worstRating: number } | null {
  const aggregate = computeVerifiedAggregateRating(
    reviews.map((r) => {
      const kind = r.reviewerKind ?? "verified";
      return {
        stars: r.stars,
        status: "visible",
        consent_public: true,
        verified_attendance: kind === "verified",
        reviewer_kind: kind,
      };
    }),
  );
  if (aggregate.reviewCount === 0 || aggregate.ratingValue === null) return null;
  return {
    reviewCount: aggregate.reviewCount,
    ratingValue: aggregate.ratingValue,
    bestRating: 5,
    worstRating: 1,
  };
}

/**
 * The aggregateRating a recap may EMIT in structured data, and the one the page
 * shows next to its reviews. Only when the decision is indexable: a noindex
 * recap never carries a rating rich result.
 */
export function recapStructuredRating(
  decision: RecapIndexDecision,
  reviews: RatingReview[],
): ReturnType<typeof recapAggregateRating> {
  if (!decision.indexable) return null;
  return recapAggregateRating(reviews);
}

export type RecapEventInput = {
  name: string;
  startDate: string | null;
  endDate: string | null;
  url: string;
  venueName?: string | null;
  city?: string | null;
  /** Verified review count; 0 means no aggregateRating is emitted. */
  reviewCount: number;
  ratingValue: number;
};

/**
 * The `SportsEvent` node for a recap.
 *
 * `aggregateRating` is omitted entirely rather than emitted with zeros —
 * a rich result with a zero rating is a rich-result rejection and a lie
 * about a session nobody rated.
 */
export function recapSportsEventJsonLd(input: RecapEventInput): Record<string, unknown> {
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: input.name,
    url: input.url,
  };

  if (input.startDate) ld.startDate = input.startDate;
  if (input.endDate) ld.endDate = input.endDate;

  if (input.venueName || input.city) {
    ld.location = {
      "@type": "Place",
      ...(input.venueName ? { name: input.venueName } : {}),
      ...(input.city ? { address: { "@type": "PostalAddress", addressLocality: input.city } } : {}),
    };
  }

  if (input.reviewCount > 0) {
    ld.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: input.ratingValue,
      reviewCount: input.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return ld;
}

/**
 * The robots value for a recap, given the decision.
 *
 * `noindex,nofollow` for a thin recap; `index,follow` once it qualifies.
 * Kept as one function so the route cannot spell the wrong string.
 */
export function recapRobots(decision: RecapIndexDecision): string {
  return decision.indexable ? "index,follow" : "noindex,nofollow";
}
