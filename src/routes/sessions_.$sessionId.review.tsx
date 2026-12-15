import { createFileRoute, Link, redirect, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BackButton } from "@/components/navigation/BackButton";
import { Trophy } from "lucide-react";
import { SessionWrapupCard } from "@/components/sessions/SessionWrapupCard";
import { SessionReviewPublicReader, SessionReviewReadingLinks, type PublicReviewReadingData } from "@/components/reviews/SessionReviewPublicReader";
import { getPublicArticle } from "@/lib/admin-articles.functions";
import { publicSessionArticleSlug } from "@/lib/session-review/public-article";
import { getReviewStoreHighlights } from "@/lib/review-store-products.functions";
import type { ReviewStoreHighlight } from "@/lib/review-store-products";
import { getPlayPageConfig, getPublicAdProviderSettings } from "@/lib/play-page.functions";
import { resolvePublicAdSettings, type PublicAdProviderSettings } from "@/lib/ad-provider";
import { isEligiblePublicReviewPublisherArticle } from "@/lib/article-review-ads";
import { AdNetworkStack } from "@/components/ads/AdNetworkStack";
import { MonetagDirectLinkCard } from "@/components/ads/MonetagDirectLinkCard";
import { HilltopAdsLiveBanner } from "@/components/ads/HilltopAdsSandboxPreview";
import { AdcashDisplaySlot } from "@/components/ads/AdcashDisplaySlot";
import { publicReviewArticleAdSlot } from "@/lib/article-review-ads";
import {
  SessionReviewSection,
  type SessionReviewSectionProps,
} from "@/components/reviews/SessionReviewSection";
import { useAuth } from "@/lib/auth";
import { getSessionDetail } from "@/lib/sessions.functions";
import {
  getSessionReviewState,
  getRecapPublicData,
  reviewRefusalMessage,
  submitGuestSessionReview,
  submitSessionReview,
} from "@/lib/session-reviews.functions";
import { claimGuestReview } from "@/lib/session-guest-claim.functions";
import {
  clearReviewClaimToken,
  loadReviewClaimToken,
  readClaimReviewIdFromLocation,
} from "@/lib/review-claim-token";
import { useI18n } from "@/lib/i18n";
import { uploadReviewPhotosToGallery } from "@/lib/review-photos";
import { getReviewLocaleCopy, type SupportedReviewLocale } from "@/lib/review-i18n";
import type {
  ReviewerKind,
  SessionReviewDraft,
  SessionReviewSubmitResult,
} from "@/components/reviews/SessionReviewForm";
import { reviewWindowFor } from "@/lib/session-review/window";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { useSessionDocumentTitle } from "@/components/sessions/SessionPremiumTitle";
import { sessionAliasKind } from "@/lib/session-premium-route-alias";

export const Route = createFileRoute("/sessions_/$sessionId/review")({
  // A premium-slug review URL must resolve through the public slug handler;
  // passing that slug to a UUID-only review reader yields an empty 200 shell.
  beforeLoad: ({ params, search }) => {
    const kind = sessionAliasKind(params.sessionId);
    if (kind === "uuid") return;
    if (kind !== "premium_slug") throw notFound();
    throw redirect({
      to: "/session/$slug/review",
      params: { slug: params.sessionId },
      search: search as never,
      replace: true,
    });
  },
  loader: async ({ params }) => {
    // Provide a real SSR reading surface to crawlers and non-JS clients.
    // Public-only server functions decide content visibility. Never SSR review form state.
    const recap = await withDeadline(
      getRecapPublicData({ data: { session_id: params.sessionId } }).catch(() => null),
      SSR_LOADER_DEADLINE_MS,
      null,
      "public review journal",
    );
    const storySlug = publicSessionArticleSlug(recap?.story?.article_url);
    const article = storySlug
      ? await withDeadline(
          getPublicArticle({ data: { slug: storySlug } }).catch(() => null),
          SSR_LOADER_DEADLINE_MS,
          null,
          "public review full article",
        )
      : null;
    const adConfig = article && !article.is_session_article_noindex
      ? await withDeadline(getPlayPageConfig().catch(() => ({})), SSR_LOADER_DEADLINE_MS, {}, "review public ad settings")
      : {};
    const adSlotId = publicReviewArticleAdSlot({ article, story: recap?.story, config: adConfig });
    const storeProducts = await withDeadline(
      getReviewStoreHighlights().catch(() => [] as ReviewStoreHighlight[]),
      SSR_LOADER_DEADLINE_MS, [] as ReviewStoreHighlight[], "review store spotlight",
    );
    // R262: public review display placements must NOT depend on an optional
    // indexable article. Keep minimal public publisher state separate from
    // the stricter article-only AdSense eligibility above.
    const publicAdSettings = await withDeadline(
      getPublicAdProviderSettings().catch(() => null),
      SSR_LOADER_DEADLINE_MS,
      null,
      "review public publisher settings",
    );
    return { recap, article, storySlug, adSlotId, publicAdSettings, storeProducts };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: "Leave a Session Review — ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Share session feedback with ILWIR SPORTS. Reviews and attendance verification are separate.",
      },
      { property: "og:title", content: "Session Feedback — ILWIR SPORTS" },
      {
        property: "og:description",
        content: "Share honest session feedback and explore the public recap.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      // Keep the review/form URL out of the index to avoid duplicate body
      // content. Google can follow the canonical published story link.
      { name: "robots", content: "noindex,follow" },
    ],
    links: loaderData?.storySlug
      ? [{ rel: "canonical", href: `https://ilwirsports.app/blog/${loaderData.storySlug}` }]
      : [],
  }),
  component: SessionReviewRoutePage,
});

const GUEST_CAPTCHA_COPY = "The security check did not pass. Please complete it again and retry.";
const GUEST_DETAILS_COPY = "Enter your name, a valid email and complete the security check first.";

/**
 * Turns a server failure into one sentence for the form. The raw message is never
 * shown: it may carry a Postgres or framework string. Stable codes map to copy.
 */
export function friendlyReviewError(err: unknown, fallback: string): Error {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const knownCodes = [
    "host_cannot_review_own_session",
    "session_not_ended",
    "session_cancelled",
    "session_participant_required",
    "review_window_closed",
    "qr_verified_attendance_required",
    "already_reviewed",
    "review_text_not_allowed",
  ];
  const code = knownCodes.find((candidate) => raw.includes(candidate));
  let message: string;
  if (code) message = reviewRefusalMessage(code);
  else if (/captcha|turnstile/i.test(raw)) message = GUEST_CAPTCHA_COPY;
  else message = fallback;
  return Object.assign(new Error(message), { friendlyMessage: message });
}

type SubmitReviewFn = (args: { data: Record<string, unknown> }) => Promise<unknown>;

export type SubmitRouteReviewInput = {
  signedIn: boolean;
  sessionId: string;
  sessionTitle: string;
  sport?: string | null;
  draft: SessionReviewDraft;
};

export type SubmitRouteReviewDeps = {
  submitReview: SubmitReviewFn;
  submitGuestReview: SubmitReviewFn;
  uploadPhotos: typeof uploadReviewPhotosToGallery;
  photoWarningCopy?: string;
};

/**
 * Submits a review from the review route.
 *
 * - Signed in: the review is saved first. Photos upload afterwards, and a photo failure
 *   becomes a non-blocking `warning`; the review is never reported as unsaved, and the
 *   insert is never retried.
 * - Guest: name, email and the Turnstile token go to `submitGuestSessionReview`. The
 *   promise resolves only on a server OK, which is what lets the form say "queued".
 */
export async function submitRouteReview(
  input: SubmitRouteReviewInput,
  deps: SubmitRouteReviewDeps,
): Promise<SessionReviewSubmitResult> {
  const { draft } = input;

  if (!input.signedIn) {
    const guestName = draft.guestName?.trim() ?? "";
    const guestEmail = draft.guestEmail?.trim() ?? "";
    const turnstileToken = draft.turnstileToken?.trim() ?? "";
    if (!guestName || !guestEmail.includes("@") || turnstileToken.length < 10) {
      throw friendlyReviewError(new Error("guest_details_missing"), GUEST_DETAILS_COPY);
    }
    try {
      const saved = await deps.submitGuestReview({
        data: {
          session_id: draft.sessionId,
          stars: draft.stars,
          tags: draft.tags,
          review_text: draft.reviewText,
          consent_public: draft.consentPublic,
          guest_name: guestName,
          guest_email: guestEmail,
          turnstile_token: turnstileToken,
          ...(draft.claimToken ? { claim_token: draft.claimToken } : {}),
        },
      });
      // RV4 — the review is saved. Offer the verified-email claim for it, but never report the
      // submit as failed because the claim could not be set up.
      const reviewId = (saved as { review_id?: unknown } | null)?.review_id;
      if (draft.claimToken && typeof reviewId === "string" && reviewId) {
        return { warning: null, guestClaim: { reviewId, claimToken: draft.claimToken } };
      }
    } catch (err: unknown) {
      throw friendlyReviewError(err, "That review could not be saved. Please try again.");
    }
    return { warning: null };
  }

  let attendanceClaimed = false;
  try {
    const saved = await deps.submitReview({
      data: {
        session_id: draft.sessionId,
        stars: draft.stars,
        tags: draft.tags,
        review_text: draft.reviewText,
        consent_public: draft.consentPublic,
        ...(draft.claimAttendance === true ? { claim_attendance: true } : {}),
      },
    });
    attendanceClaimed = Boolean((saved as { attendanceClaimed?: boolean } | null)?.attendanceClaimed);
  } catch (err: unknown) {
    throw friendlyReviewError(err, "That review could not be saved. Please try again.");
  }

  // The review is saved. From here on, nothing may say it failed.
  if (!draft.photoFiles || draft.photoFiles.length === 0) return { warning: null, attendanceClaimed };
  try {
    await deps.uploadPhotos({
      sessionId: draft.sessionId,
      sessionTitle: input.sessionTitle,
      files: draft.photoFiles,
      consentPublic: draft.consentPublic,
      sport: input.sport ?? null,
    });
    return { warning: null, attendanceClaimed };
  } catch {
    return {
      warning: deps.photoWarningCopy ?? getReviewLocaleCopy("en").photoUploadWarning,
      attendanceClaimed,
    };
  }
}

export type SessionReviewDeepLinkSheetProps = {
  sessionId: string;
  sessionTitle?: string;
  signedIn?: boolean;
  isHost?: boolean;
  canReview?: boolean;
  alreadyReviewed?: boolean;
  reviewerKind?: ReviewerKind;
  canClaimAttendance?: boolean;
  locale?: SupportedReviewLocale;
  onSubmit?: SessionReviewSectionProps["onSubmit"];
  onSignInClick?: () => void;
  embedded?: boolean;
};

export function SessionReviewDeepLinkSheet({
  sessionId,
  sessionTitle = "Session",
  signedIn = false,
  isHost = false,
  canReview = false,
  alreadyReviewed = false,
  reviewerKind,
  canClaimAttendance = false,
  locale = "en",
  onSubmit,
  onSignInClick,
  embedded = false,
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
      window.location.assign(`/login?tab=signin&redirect=${encodeURIComponent(target)}`);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-16">
      {!embedded && <header className="flex items-center justify-between gap-3 border-b border-border bg-background/85 px-5 py-3 backdrop-blur">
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
      </header>}

      <main className="mx-auto max-w-xl py-4">
        <SessionReviewSection
          sessionId={sessionId}
          sessionTitle={sessionTitle}
          isHost={isHost}
          canReview={canReview}
          alreadyReviewed={alreadyReviewed}
          reviewerKind={effectiveKind}
          canClaimAttendance={canClaimAttendance}
          locale={locale}
          onSignInClick={handleSignIn}
          hidePrompt={embedded}
          onSubmit={
            onSubmit ??
            (async () => {
              throw new Error("Review submission is unavailable.");
            })
          }
        />
      </main>
    </div>
  );
}

function ReviewRouteFrame({
  sessionId,
  children,
}: {
  sessionId: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background pb-16">
      <header className="flex items-center gap-3 border-b border-border bg-background/85 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo={`/sessions/${sessionId}`} />
        <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-gold">
          Session review
        </p>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

function ReviewRouteSkeleton() {
  return (
    <div role="status" aria-label="Loading review" className="space-y-4 animate-pulse">
      <div className="h-6 w-2/3 rounded bg-card/70" />
      <div className="h-11 w-full rounded-xl bg-card/70" />
      <div className="h-32 w-full rounded-2xl bg-card/70" />
    </div>
  );
}

function ReviewRouteError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-3 rounded-2xl border border-rose-400/30 bg-rose-400/5 p-4">
      <p className="text-sm text-rose-200">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-pearl"
      >
        Try again
      </button>
    </div>
  );
}

function SessionReviewRoutePage() {
  const { sessionId } = Route.useParams();
  const reading = Route.useLoaderData();
  return <SessionReviewRouteComponent sessionId={sessionId}
    initialRecap={reading?.recap ?? null}
    initialArticle={reading?.article ?? null}
    initialAdSlotId={reading?.adSlotId ?? null}
    initialPublicAdSettings={reading?.publicAdSettings ?? null}
    initialStoreProducts={reading?.storeProducts ?? []} />;
}

export function SessionReviewRouteComponent({
  sessionId,
  initialRecap,
  initialArticle,
  initialAdSlotId,
  initialPublicAdSettings,
  initialStoreProducts,
}: {
  sessionId: string;
  initialRecap?: Awaited<ReturnType<typeof getRecapPublicData>> | null;
  initialArticle?: Awaited<ReturnType<typeof getPublicArticle>> | null;
  initialAdSlotId?: string | null;
  initialPublicAdSettings?: PublicAdProviderSettings | null;
  initialStoreProducts?: ReviewStoreHighlight[];
}) {
  const { user, loading: authLoading } = useAuth();
  const { t } = useI18n();
  const fetchDetail = useServerFn(getSessionDetail);
  const fetchReviewState = useServerFn(getSessionReviewState);
  const fetchRecap = useServerFn(getRecapPublicData);
  const fetchPublicArticle = useServerFn(getPublicArticle);
  const fetchStoreHighlights = useServerFn(getReviewStoreHighlights);
  const fetchPublicAdSettings = useServerFn(getPublicAdProviderSettings);
  const adSettingsQ = useQuery({
    queryKey: ["review-public-ad-provider-settings"],
    enabled: true,
    initialData: initialPublicAdSettings ?? undefined,
    queryFn: () => fetchPublicAdSettings(),
    staleTime: 15_000,
    refetchInterval: 45_000,
  });
  const submitReview = useServerFn(submitSessionReview);
  const submitGuestReview = useServerFn(submitGuestSessionReview);
  const claimReview = useServerFn(claimGuestReview);
  const [claimResult, setClaimResult] = useState<"idle" | "linked" | "refused">("idle");

  const detailQ = useQuery({
    queryKey: ["session-review-deeplink-detail", sessionId],
    queryFn: () => fetchDetail({ data: { id: sessionId } }),
  });

  const signedIn = Boolean(user?.id);

  const reviewStateQ = useQuery({
    queryKey: ["session-review-deeplink-state", sessionId, user?.id ?? "guest"],
    enabled: signedIn,
    queryFn: () => fetchReviewState({ data: { session_id: sessionId } }),
  });

  const session = (detailQ.data as any)?.session;
  const sessionTitle = String(session?.title ?? "Session");
  useSessionDocumentTitle(session?.title ?? null, "Session Review");
  const reviewState = reviewStateQ.data;
  const recapQ = useQuery({
    queryKey: ["session-review-public-recap", sessionId],
    initialData: initialRecap ?? undefined,
    enabled: Boolean(session && session.visibility === "public"),
    queryFn: () => fetchRecap({ data: { session_id: sessionId } }),
  });
  const storySlug = publicSessionArticleSlug(recapQ.data?.story?.article_url);
  const storeHighlightsQ = useQuery({
    queryKey: ["session-review-store-highlights"],
    initialData: initialStoreProducts ?? undefined,
    queryFn: () => fetchStoreHighlights(),
    staleTime: 0,
    retry: false,
  });
  const articleQ = useQuery({
    queryKey: ["session-review-public-full-article", sessionId, storySlug],
    initialData: initialArticle ?? undefined,
    enabled: Boolean(storySlug),
    retry: false,
    queryFn: () => fetchPublicArticle({ data: { slug: storySlug! } }),
  });
  const windowState = reviewWindowFor({
    endAt: session?.end_at ?? null,
    status: session?.status ?? null,
    now: new Date(),
  });
  // The article is written about a match that has been played. Rendering it (or
  // serving ads beside it) before the session ends puts a generated story on a
  // public page about a future event; the facts strip stays, future tense.
  const sessionHasEnded = windowState.state === "open" || windowState.state === "closed";

  // RV4 — the one-tap link comes back here with `?claim_review=<id>`. The token lives in this tab's
  // sessionStorage, so only the browser that posted the review can finish the claim. Any failure is
  // reported as one neutral sentence: the server never says which rule refused.
  useEffect(() => {
    if (!signedIn) return;
    const reviewId = readClaimReviewIdFromLocation();
    if (!reviewId) return;
    const claimToken = loadReviewClaimToken(reviewId);
    if (!claimToken) {
      setClaimResult("refused");
      return;
    }
    let cancelled = false;
    claimReview({ data: { review_id: reviewId, claim_token: claimToken } })
      .then(() => {
        if (cancelled) return;
        clearReviewClaimToken(reviewId);
        setClaimResult("linked");
        void reviewStateQ.refetch();
      })
      .catch(() => {
        if (!cancelled) setClaimResult("refused");
      });
    return () => {
      cancelled = true;
    };
    // `claimReview` and `reviewStateQ` are stable per mount; re-running would re-claim on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, sessionId]);

  // Never show the member form before the viewer's state is known: wait for auth,
  // the session, and (for a signed-in viewer) the review state.
  const stateKnown = !authLoading && (!signedIn || reviewStateQ.isSuccess);

  const handleReviewSubmit: SessionReviewSectionProps["onSubmit"] = (draft) =>
    submitRouteReview(
      {
        signedIn,
        sessionId: draft.sessionId,
        sessionTitle,
        sport: session?.sports?.name ?? null,
        draft,
      },
      {
        submitReview: submitReview as SubmitReviewFn,
        submitGuestReview: submitGuestReview as SubmitReviewFn,
        uploadPhotos: uploadReviewPhotosToGallery,
      },
    );

  return (
    <ReviewRouteFrame sessionId={sessionId}>
      <SessionReviewPublicReader
        sessionId={sessionId}
        sessionTitle={sessionTitle}
        recap={recapQ.data as PublicReviewReadingData | null | undefined}
        publicArticle={sessionHasEnded ? (articleQ.data ?? null) : null}
        storeProducts={storeHighlightsQ.data ?? initialStoreProducts ?? []}
        adSlotId={initialAdSlotId}
        loading={detailQ.isPending || (Boolean(session && session.visibility === "public") && recapQ.isPending) || Boolean(storySlug && articleQ.isPending)}
      />
      {claimResult !== "idle" ? (
        <p
          data-testid="guest-review-claim-result"
          role="status"
          aria-live="polite"
          className="mb-4 rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 text-sm leading-relaxed text-emerald-100"
        >
          {t(
            claimResult === "linked"
              ? "sessions.review.guest.claimReturned"
              : "sessions.review.guest.claimReturnedRefused",
          )}
        </p>
      ) : null}
      {session && windowState.state === "open" && (
        <section data-testid="review-mvp-spotlight" aria-label="Session MVP voting"
          className="mb-6 rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/10 via-card/80 to-emerald-glow/5 p-4 shadow-[0_14px_40px_-28px_rgba(245,158,11,0.5)] sm:p-5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-300">Matchday recognition</p>
          <h2 className="mt-1 flex items-center gap-2 font-display text-xl font-bold text-pearl"><Trophy aria-hidden="true" className="h-5 w-5 shrink-0 text-amber-300" /> Vote for session MVP</h2>
          <p className="mt-2 text-sm leading-relaxed text-mist">
            The host and joined non-host players can each vote once for a joined teammate when voting opens — no QR scan required.
            Voting closes 48 hours after the match ends. Guests can review, but cannot vote or see the private lineup.
          </p>
          {signedIn ? (
            <SessionWrapupCard sessionId={sessionId} status="completed" />
          ) : (
            <p className="mt-3 text-xs leading-6 text-amber-100">
              To vote next time, join an ILWIR SPORTS session as a player. Private player profiles remain hidden; reviewing and confirming attendance are separate.
            </p>
          )}
        </section>
      )}
      {sessionHasEnded && initialPublicAdSettings && adSettingsQ.data &&
        session?.visibility === "public" && Boolean(recapQ.data?.session) &&
        isEligiblePublicReviewPublisherArticle({
          article: articleQ.data ?? null, story: recapQ.data?.story,
        }) && adSettingsQ.data.enabledProviders.includes("adsense") &&
        adSettingsQ.data.adsenseAccountApproved === true &&
        adSettingsQ.data.adsenseServingEnabled === true && Boolean(initialAdSlotId) && (
          <section data-testid="review-premium-publisher-placements"
            aria-label="Sponsored links" className="mb-6 empty:hidden">
            <AdNetworkStack placement="article" settings={adSettingsQ.data}
              googleSlotId={initialAdSlotId ?? undefined} paddingX={0} allowLiveAds />
          </section>
        )}
      {session?.visibility === "public" &&
        (windowState.state === "open" || windowState.state === "closed") && (
        <section data-testid="review-visual-banner-placements" aria-label="Sponsored advertising"
          className="mb-6 flex w-full flex-col items-center gap-4 empty:hidden">
          <MonetagDirectLinkCard
            enabled={Boolean((adSettingsQ.data ?? initialPublicAdSettings)?.enabledProviders.includes("monetag") &&
              (adSettingsQ.data ?? initialPublicAdSettings)?.monetagAccountApproved === true)}
            placement="review" />
          <HilltopAdsLiveBanner
            enabled={Boolean((adSettingsQ.data ?? initialPublicAdSettings)?.enabledProviders.includes("hilltopads") &&
              (adSettingsQ.data ?? initialPublicAdSettings)?.hilltopBannerOnlyApproved === true)}
            paddingX={0} />
          <AdcashDisplaySlot
            enabled={Boolean((adSettingsQ.data ?? initialPublicAdSettings)?.enabledProviders.includes("adcash") &&
              (adSettingsQ.data ?? initialPublicAdSettings)?.adcashAccountApproved === true &&
              (adSettingsQ.data ?? initialPublicAdSettings)?.adcashServingEnabled === true)}
            zoneId={(adSettingsQ.data ?? initialPublicAdSettings)?.adcashDisplayZoneId}
            placement="review" />
        </section>
      )}
      {detailQ.isPending ? (
        <ReviewRouteSkeleton />
      ) : detailQ.isError ? (
        <ReviewRouteError
          message="We couldn't load this session. Check your connection and try again."
          onRetry={() => void detailQ.refetch()}
        />
      ) : !stateKnown && signedIn && reviewStateQ.isError ? (
        <ReviewRouteError
          message="We couldn't check your review eligibility. Try again."
          onRetry={() => void reviewStateQ.refetch()}
        />
      ) : !stateKnown ? (
        <ReviewRouteSkeleton />
      ) : windowState.state !== "open" ? (
        <p role="status" className="text-sm text-muted-foreground">
          {windowState.state === "cancelled"
            ? "Reviews are unavailable for a cancelled session."
            : windowState.state === "closed"
              ? "The 14-day review window has closed."
              : "Reviews open once the session has ended."}
        </p>
      ) : !signedIn ? (
        <section aria-label="Guest review and account options"
          className="rounded-2xl border border-gold/25 bg-card/60 p-3 sm:p-5">
          <h2 className="px-3 pt-3 font-display text-lg font-bold text-pearl">Share your experience as a guest</h2>
          <p className="px-3 pt-1 text-sm leading-6 text-mist">
            Guests can send a moderated review with an email verification step. An email address
            alone never links an existing account or proves attendance. Sign in and verify ownership
            to claim the review; only an eligible account can earn review XP.
          </p>
          <div className="mt-3 flex flex-wrap gap-2 px-3">
            <Link to="/login" search={{ tab: "signin", redirect: `/sessions/${sessionId}/review#leave-review` }}
              className="inline-flex min-h-11 items-center rounded-xl border border-gold/40 bg-gold/10 px-4 text-xs font-bold text-gold">
              Sign in to ILWIR
            </Link>
            <Link to="/login" search={{ tab: "signup", redirect: `/sessions/${sessionId}/review#leave-review` }}
              className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-4 text-xs font-semibold text-pearl">
              Create an account
            </Link>
          </div>
          <SessionReviewDeepLinkSheet
            sessionId={sessionId}
            sessionTitle={sessionTitle}
            embedded
            signedIn={false}
            canReview
            reviewerKind="guest"
            onSubmit={handleReviewSubmit}
          />
        </section>
      ) : (
        <SessionReviewDeepLinkSheet
          sessionId={sessionId}
          sessionTitle={sessionTitle}
          embedded
          signedIn={signedIn}
          isHost={Boolean(reviewState?.isHost)}
          canReview={signedIn ? Boolean(reviewState?.canReview) : true}
          // A joined player who did not scan in is a MEMBER reviewer: never show the verified tick for them.
          reviewerKind={reviewState?.kind === "member" ? "member" : undefined}
          canClaimAttendance={reviewState?.viewerMembership === "joined"}
          alreadyReviewed={Boolean(reviewState?.alreadyReviewed)}
          onSubmit={handleReviewSubmit}
        />
      )}
      <SessionReviewReadingLinks sessionId={sessionId}
        recap={recapQ.data as PublicReviewReadingData | null | undefined} />
    </ReviewRouteFrame>
  );
}
