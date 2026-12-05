import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useI18n } from "@/lib/i18n";
import { ReviewStaffChip } from "./ReviewStaffChip";
import { listPublicSessionReviews } from "@/lib/session-reviews.functions";

export type PublicSessionReviewRow = {
  id: string;
  stars: number;
  tags: string[];
  review_text: string;
  created_at: string;
  reviewer_kind?: string;
  verified_attendance?: boolean;
  guest_name?: string | null;
};

/**
 * The public reviews of one session (visible and consented), read signed-out.
 * Each row carries the staff moderation chip, which renders only for staff with the
 * Staff Lens on. Loading, error (with retry) and empty states are explicit.
 */
export function SessionReviewList({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
  const listFn = useServerFn(listPublicSessionReviews);
  const reviewsQ = useQuery({
    queryKey: ["session-public-reviews", sessionId],
    // This list is a flat summary of the session, not a paged reading surface, so
    // it keeps the pre-SB-31 ceiling explicitly instead of taking the 10-row page
    // default meant for the article section.
    queryFn: () => listFn({ data: { session_id: sessionId, limit: 50 } }),
  });

  if (reviewsQ.isPending) {
    return (
      <section className="mt-6 px-5" aria-label="Session reviews">
        <p role="status" className="text-sm text-mist">
          Loading reviews…
        </p>
      </section>
    );
  }

  if (reviewsQ.isError) {
    return (
      <section className="mt-6 px-5" aria-label="Session reviews">
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-200">
          <span>Reviews could not load.</span>
          <button
            type="button"
            onClick={() => void reviewsQ.refetch()}
            className="min-h-9 rounded-lg border border-border px-3 text-xs font-semibold text-pearl"
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  const reviews = ((reviewsQ.data?.reviews ?? []) as PublicSessionReviewRow[]);
  if (reviews.length === 0) {
    return (
      <section className="mt-6 px-5" aria-label="Session reviews">
        <p className="text-sm text-mist">{t("hk.noReviews")}</p>
      </section>
    );
  }

  return (
    <section className="mt-6 space-y-3 px-5" aria-label="Session reviews">
      <h2 className="text-sm font-semibold text-pearl">Player reviews</h2>
      <ul className="space-y-3">
        {reviews.map((review) => (
          <li key={review.id} className="rounded-2xl border border-white/10 bg-card/70 p-4">
            <p className="text-sm text-amber-200" aria-label={`${review.stars} out of 5 stars`}>
              {"★".repeat(review.stars)}
              <span className="text-mist">{"☆".repeat(Math.max(0, 5 - review.stars))}</span>
            </p>
            <p className="mt-1 text-xs text-mist">
              {review.reviewer_kind === "guest" ? `Guest: ${review.guest_name ?? "Guest"}` : null}
              {review.reviewer_kind === "verified" ? "Verified attendee" : null}
            </p>
            {review.review_text ? (
              <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm text-pearl">
                {review.review_text}
              </p>
            ) : null}
            <ReviewStaffChip
              targetId={review.id}
              currentStatus="visible"
              onModerated={() => reviewsQ.refetch().then(() => undefined)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
