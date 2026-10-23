import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BackButton } from "@/components/navigation/BackButton";
import {
  SessionReviewSection,
  type SessionReviewSectionProps,
} from "@/components/reviews/SessionReviewSection";
import { useAuth } from "@/lib/auth";
import { getSessionDetail } from "@/lib/sessions.functions";
import {
  getSessionReviewState,
  submitSessionReview,
} from "@/lib/session-reviews.functions";
import { uploadReviewPhotosToGallery } from "@/lib/review-photos";
import type { SupportedReviewLocale } from "@/lib/review-i18n";
import type { ReviewerKind, SessionReviewDraft } from "@/components/reviews/SessionReviewForm";

export const Route = createFileRoute("/sessions/$sessionId/review" as any)({
  head: () => ({
    meta: [
      { title: "Leave a Session Review — ILWIR SPORTS" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SessionReviewRouteComponent,
});

export type SessionReviewDeepLinkSheetProps = {
  sessionId: string;
  sessionTitle?: string;
  signedIn?: boolean;
  isHost?: boolean;
  canReview?: boolean;
  alreadyReviewed?: boolean;
  reviewerKind?: ReviewerKind;
  locale?: SupportedReviewLocale;
  onSubmit?: SessionReviewSectionProps["onSubmit"];
  onSignInClick?: () => void;
};

export function SessionReviewDeepLinkSheet({
  sessionId,
  sessionTitle = "Session",
  signedIn = false,
  isHost = false,
  canReview = false,
  alreadyReviewed = false,
  reviewerKind,
  locale = "en",
  onSubmit,
  onSignInClick,
}: SessionReviewDeepLinkSheetProps) {
  const effectiveKind: ReviewerKind =
    reviewerKind ?? (!signedIn ? "guest" : canReview ? "verified" : "member");

  const handleSignIn = () => {
    if (onSignInClick) {
      onSignInClick();
      return;
    }
    if (typeof window !== "undefined") {
      const target = `/sessions/${encodeURIComponent(sessionId)}/review#leave-review`;
      window.location.assign(`/auth?redirect=${encodeURIComponent(target)}`);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-16">
      <header className="flex items-center justify-between gap-3 border-b border-border bg-background/85 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <BackButton fallbackTo={`/sessions/${sessionId}`} />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-gold">
              Session review
            </p>
            <h1 className="font-display text-base font-bold text-pearl">{sessionTitle}</h1>
          </div>
        </div>
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="text-xs font-semibold text-emerald-200 underline decoration-emerald-200/40 underline-offset-4"
        >
          Back to session
        </Link>
      </header>

      <main className="mx-auto max-w-xl py-4">
        <SessionReviewSection
          sessionId={sessionId}
          sessionTitle={sessionTitle}
          isHost={isHost}
          canReview={signedIn ? canReview : true}
          alreadyReviewed={alreadyReviewed}
          reviewerKind={effectiveKind}
          locale={locale}
          onSignInClick={handleSignIn}
          onSubmit={
            onSubmit ??
            (async () => {
              /* Default no-op when rendered standalone without server handler */
            })
          }
        />
      </main>
    </div>
  );
}

function SessionReviewRouteComponent() {
  const { sessionId } = Route.useParams();
  const { user } = useAuth();
  const fetchDetail = useServerFn(getSessionDetail);
  const fetchReviewState = useServerFn(getSessionReviewState);
  const submitReview = useServerFn(submitSessionReview);

  const detailQ = useQuery({
    queryKey: ["session-review-deeplink-detail", sessionId],
    queryFn: () => fetchDetail({ data: { id: sessionId } }),
  });

  const reviewStateQ = useQuery({
    queryKey: ["session-review-deeplink-state", sessionId, user?.id ?? "guest"],
    enabled: Boolean(user?.id),
    queryFn: () => fetchReviewState({ data: { session_id: sessionId } }),
  });

  const session = (detailQ.data as any)?.session;
  const sessionTitle = String(session?.title ?? "Session");
  const signedIn = Boolean(user?.id);
  const reviewState = reviewStateQ.data;

  async function handleRouteSubmit(draft: SessionReviewDraft) {
    if (signedIn) {
      await submitReview({
        data: {
          session_id: draft.sessionId,
          stars: draft.stars,
          tags: draft.tags,
          review_text: draft.reviewText,
          consent_public: draft.consentPublic,
        },
      });
      if (draft.photoFiles && draft.photoFiles.length > 0) {
        await uploadReviewPhotosToGallery({
          sessionId: draft.sessionId,
          sessionTitle,
          files: draft.photoFiles,
          consentPublic: draft.consentPublic,
          sport: session?.sports?.name ?? null,
        });
      }
    }
  }

  return (
    <SessionReviewDeepLinkSheet
      sessionId={sessionId}
      sessionTitle={sessionTitle}
      signedIn={signedIn}
      isHost={Boolean(reviewState?.isHost)}
      canReview={Boolean(reviewState?.canReview)}
      alreadyReviewed={Boolean(reviewState?.alreadyReviewed)}
      onSubmit={handleRouteSubmit}
    />
  );
}
