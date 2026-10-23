import { ReviewStaffChip } from "./ReviewStaffChip";

export type RecapReviewRow = {
  id: string;
  stars: number;
  review_text: string;
  created_at: string;
};

export type RecapRatingSummary = {
  reviewCount: number;
  ratingValue: number;
};

/**
 * The verified reviews and their rating, rendered in the recap's server-rendered body.
 * Reads only from the loader payload, so crawlers and no-JS readers see the same
 * reviews the rating is computed from.
 */
export function RecapReviewsBlock({
  reviews,
  rating,
  onModerated,
}: {
  reviews: RecapReviewRow[];
  rating: RecapRatingSummary | null;
  onModerated?: () => void;
}) {
  return (
    <section
      aria-labelledby="recap-reviews-heading"
      className="rounded-3xl border border-border bg-card/60 p-5"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">Verified reviews</p>
      <h2 id="recap-reviews-heading" className="mt-1 font-display text-lg font-bold text-pearl">
        What players said
      </h2>

      {rating && reviews.length > 0 ? (
        <p className="mt-2 text-sm text-pearl" data-testid="recap-rating">
          <span className="font-semibold text-gold">{rating.ratingValue.toFixed(1)}</span> out of 5 from{" "}
          {rating.reviewCount} verified {rating.reviewCount === 1 ? "review" : "reviews"}
        </p>
      ) : null}

      {reviews.length === 0 ? (
        <p className="mt-3 text-sm text-mist">No verified reviews yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reviews.map((review) => (
            <li key={review.id} className="rounded-2xl border border-border/60 bg-onyx/40 p-3">
              <p className="text-sm text-amber-200" aria-label={`${review.stars} out of 5 stars`}>
                {"★".repeat(review.stars)}
                <span className="text-mist">{"☆".repeat(Math.max(0, 5 - review.stars))}</span>
              </p>
              {review.review_text ? (
                <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm text-pearl">
                  {review.review_text}
                </p>
              ) : null}
              <ReviewStaffChip targetId={review.id} currentStatus="visible" onModerated={onModerated} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
