import { ReviewPlayerIdentity } from "./ReviewPlayerIdentity";
import type { PublicPlayer } from "@/lib/session-review/public-projections";
import { ReviewStaffChip } from "./ReviewStaffChip";

export type RecapReviewRow = {
  profile?: PublicPlayer | null;
  id: string;
  stars: number;
  review_text: string;
  created_at: string;
  reviewer_kind?: string;
  verified_attendance?: boolean;
  guest_name?: string | null;
};

export type RecapRatingSummary = {
  reviewCount: number;
  ratingValue: number;
};

/**
 * Public, consented, approved reviews and their verified-only aggregate rating,
 * rendered in the recap's server-rendered body.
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
      <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">Public session reviews</p>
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
        <p className="mt-3 text-sm text-mist">No approved public reviews yet. Submitted member and guest reviews appear here only after moderation and public consent.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reviews.map((review) => (
            <li key={review.id} className="rounded-2xl border border-border/60 bg-onyx/40 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-mist">
                <span className="font-semibold text-pearl">
                  <ReviewPlayerIdentity profile={review.profile} fallback={review.reviewer_kind === "guest" ? (review.guest_name?.trim() || "Guest") : "ILWIR player"} />
                </span>
                <span className="rounded-full border border-border/60 px-2 py-0.5">
                  {review.reviewer_kind === "verified" && review.verified_attendance ? "QR-verified attendee" : review.reviewer_kind === "guest" ? "Guest review" : "Member feedback · not QR verified"}
                </span>
                <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleDateString("en-MY")}</time>
              </div>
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
