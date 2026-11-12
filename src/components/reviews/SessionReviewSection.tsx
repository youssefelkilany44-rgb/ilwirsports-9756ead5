import {
  SessionReviewForm,
  VerifiedReviewBadge,
  type ReviewerKind,
  type SessionReviewFormProps,
} from "./SessionReviewForm";
import { HostReviewNudges, SessionReviewPrompt } from "./SessionReviewNudges";
import type { SupportedReviewLocale } from "@/lib/review-i18n";

export { VerifiedReviewBadge };

/**
 * T142 / T143 / T181 — the review block on the session page.
 *
 * Extracted from the route rather than inlined because the route is ~1,800
 * lines and renders a dozen unrelated panels; a review surface buried in there
 * is untestable, and an untestable review form is how "we shipped reviews"
 * becomes "nobody could find the review form".
 *
 * Four mutually exclusive states, in this order:
 *
 * 1. **Host** — the collect-reviews card. A host cannot review their own
 *    session (the schema derives `host_id` separately and the RPC refuses a
 *    self-review), so showing them the player form would be a dead control.
 * 2. **Already reviewed** — a thank-you, not a second form. The unique
 *    constraint is `(session_id, reviewer_id)`, so a second submit would fail
 *    at the database; refusing it in the UI is the honest version.
 * 3. **Eligible (or explicit guest/member review kind)** — the prompt (which
 *    anchors to `#leave-review`) plus the form itself, inside the anchor target.
 * 4. **Not eligible** — nothing at all. An empty section with a heading would
 *    read as a broken feature.
 *
 * Presentational on purpose: every state is a prop, so the tests can pin the
 * decision without a router, a session query or a server function.
 */
export type SessionReviewSectionProps = {
  sessionId: string;
  sessionTitle: string;
  /** Viewer owns this session. */
  isHost: boolean;
  /** Attended (QR-verified), session ended, inside the review window, not yet reviewed. */
  canReview: boolean;
  /** Viewer already has a review on this session. */
  alreadyReviewed: boolean;
  onSubmit: SessionReviewFormProps["onSubmit"];
  xpAmount?: number;
  reviewerKind?: ReviewerKind;
  canClaimAttendance?: boolean;
  locale?: SupportedReviewLocale;
  onSignInClick?: () => void;
  photoFiles?: File[];
  onPhotosChange?: (files: File[]) => void;
  /** Avoid duplicate headings when embedded in the dedicated review page. */
  hidePrompt?: boolean;
};

export function SessionReviewSection({
  sessionId,
  sessionTitle,
  isHost,
  canReview,
  alreadyReviewed,
  onSubmit,
  xpAmount,
  reviewerKind,
  canClaimAttendance,
  locale,
  onSignInClick,
  photoFiles,
  onPhotosChange,
  hidePrompt = false,
}: SessionReviewSectionProps) {
  if (isHost) {
    return (
      <section className="mt-6 px-5" aria-label="Reviews">
        <HostReviewNudges sessionId={sessionId} sessionTitle={sessionTitle} />
      </section>
    );
  }

  if (alreadyReviewed) {
    return (
      <section className="mt-6 px-5" aria-label="Reviews">
        <p
          role="status"
          className="rounded-2xl border border-white/10 bg-card/70 p-4 text-sm text-mist"
        >
          You already reviewed this session — thank you. Honest feedback is what keeps the standard
          up.
        </p>
      </section>
    );
  }

  if (!canReview) return null;

  return (
    <section id="leave-review" className="mt-6 space-y-4 px-5 scroll-mt-24" aria-label="Reviews">
      {!hidePrompt && <SessionReviewPrompt sessionId={sessionId} />}
      <SessionReviewForm
        sessionId={sessionId}
        onSubmit={onSubmit}
        xpAmount={xpAmount}
        reviewerKind={reviewerKind}
        canClaimAttendance={canClaimAttendance}
        locale={locale}
        onSignInClick={onSignInClick}
        photoFiles={photoFiles}
        onPhotosChange={onPhotosChange}
      />
    </section>
  );
}
