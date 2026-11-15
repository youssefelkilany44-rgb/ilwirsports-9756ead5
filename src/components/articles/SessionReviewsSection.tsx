import { OwnSessionReview } from "@/components/reviews/OwnSessionReview";
import { ReviewPlayerIdentity } from "@/components/reviews/ReviewPlayerIdentity";
import type { PublicPlayer } from "@/lib/session-review/public-projections";
import { useSessionPublicRefresh } from "@/hooks/use-session-public-refresh";
import { Button } from "@/components/ui/button";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { listPublicSessionReviews, listPublicSessionPhotos } from "@/lib/session-reviews.functions";
import { PublicSessionGallery } from "@/components/reviews/PublicSessionGallery";
import { useI18n } from "@/lib/i18n";

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** SB-31: the server page size. The section never slices client-side. */
const PAGE_SIZE = 10;

type ArticleReviewRow = {
  profile?: PublicPlayer | null;
  id: string;
  stars: number;
  review_text: string;
  created_at: string;
  reviewer_kind?: string;
  verified_attendance?: boolean;
  guest_name?: string | null;
};

type Props = {
  sessionId: string;
  sessionSlug: string | null;
  /** True only once the session has ended. The review link page checks eligibility itself. */
  sessionEnded: boolean;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kuala_Lumpur",
});

function starGlyphs(stars: number, t: Translate): { filled: string; empty: string; label: string } {
  const safe = Math.min(5, Math.max(0, Math.round(stars)));
  return {
    filled: "★".repeat(safe),
    empty: "☆".repeat(5 - safe),
    label: t("articles.reviews.stars", { count: safe }),
  };
}

function displayName(row: ArticleReviewRow, t: Translate): string {
  if (row.reviewer_kind === "guest") return row.guest_name?.trim() || t("articles.reviews.guest");
  return t("articles.reviews.player");
}

function formatDate(value: string): string | null {
  const time = Date.parse(value);
  return Number.isFinite(time) ? dateFormat.format(new Date(time)) : null;
}

/**
 * FR-023 — the Reviews section under a session article on /blog/<slug>.
 *
 * Reads the public reviews through `listPublicSessionReviews`, which already
 * keeps only visible, consented rows of a public session. Newest first, ten at a
 * time, paged on the server (SB-31): "Show more reviews" asks for the next
 * offset and appends it, so a long list costs one small read per page instead of
 * one big read. Read-only for everyone; the review link appears only after the
 * session has ended. Show the verified-only aggregate separately; every approved
 * public review still carries its own stars, including member/guest reviews.
 */
export function SessionReviewsSection({ sessionId, sessionSlug, sessionEnded }: Props) {
  useSessionPublicRefresh(sessionId);
  const listFn = useServerFn(listPublicSessionReviews);
  const listPhotos = useServerFn(listPublicSessionPhotos);
  const photosQ = useQuery({ queryKey: ["session-public-gallery",sessionId], queryFn:()=>listPhotos({ data:{session_id:sessionId} }) });
  const { t } = useI18n();
  const reviewsQ = useInfiniteQuery({
    queryKey: ["session-article-reviews", sessionId],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      (await listFn({
        data: { session_id: sessionId, offset: pageParam, limit: PAGE_SIZE },
      })) ?? null,
    getNextPageParam: (last) =>
      last?.hasMore && typeof last.nextOffset === "number" ? last.nextOffset : undefined,
  });

  const headingId = "session-article-reviews-heading";

  let body;
  if (reviewsQ.isPending) {
    body = (
      <>
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {t("articles.reviews.loading")}
        </p>
        <div aria-hidden="true" className="mt-3 space-y-3">
          <div className="h-20 rounded-xl bg-card/60 motion-safe:animate-pulse" />
          <div className="h-20 rounded-xl bg-card/60 motion-safe:animate-pulse" />
        </div>
      </>
    );
  } else if (reviewsQ.isError && !reviewsQ.data) {
    body = (
      <div
        role="alert"
        className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
      >
        <span>{t("articles.reviews.error")}</span>
        <button
          type="button"
          onClick={() => void reviewsQ.refetch()}
          className="inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground"
        >
          {t("articles.reviews.retry")}
        </button>
      </div>
    );
  } else {
    const rows = (reviewsQ.data?.pages ?? [])
      .flatMap((page) => (page?.reviews ?? []) as ArticleReviewRow[])
      .slice()
      .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));

    if (rows.length === 0) {
      body = (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">{t("articles.reviews.none")}</p>
          {sessionEnded && sessionSlug ? (
            <p>
              <Link
                to="/session/$slug/review"
                params={{ slug: sessionSlug }}
                className="inline-flex min-h-[44px] items-center text-sm text-emerald-glow underline underline-offset-4"
              >
                {t("articles.reviews.leaveFirst")}
              </Link>
            </p>
          ) : null}
        </div>
      );
    } else {
      body = (
        <>
          <ul className="mt-4 space-y-3">
            {rows.map((row) => {
              const stars = starGlyphs(row.stars, t);
              const date = formatDate(row.created_at);
              return (
                <li key={row.id} className="rounded-xl border border-border/60 bg-card/40 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span role="img" aria-label={stars.label} className="text-amber-200">
                      <span aria-hidden="true">{stars.filled}</span>
                      <span aria-hidden="true" className="text-muted-foreground">
                        {stars.empty}
                      </span>
                    </span>
                    <span className="text-sm font-medium text-foreground">
                      <ReviewPlayerIdentity profile={row.profile} fallback={displayName(row, t)} />
                    </span>
                    {row.verified_attendance === true && row.reviewer_kind === "verified" ? (
                      <span className="rounded-full border border-emerald-glow/40 px-2 py-0.5 text-xs text-emerald-glow">
                        {t("articles.reviews.verified")}
                      </span>
                    ) : null}
                    {date ? (
                      <time dateTime={row.created_at} className="text-xs text-muted-foreground">
                        {date}
                      </time>
                    ) : null}
                  </div>
                  {row.review_text ? (
                    <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm text-foreground">
                      {row.review_text}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {/* A failed next page must never hide the page already read. */}
          {reviewsQ.isFetchNextPageError ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
            >
              <span>{t("articles.reviews.error")}</span>
              <button
                type="button"
                onClick={() => void reviewsQ.fetchNextPage()}
                className="inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground"
              >
                {t("articles.reviews.retry")}
              </button>
            </div>
          ) : reviewsQ.hasNextPage ? (
            <button
              type="button"
              onClick={() => void reviewsQ.fetchNextPage()}
              disabled={reviewsQ.isFetchingNextPage}
              aria-busy={reviewsQ.isFetchingNextPage}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground disabled:opacity-60"
            >
              {t("articles.reviews.showMore")}
            </button>
          ) : null}
        </>
      );
    }
  }

  return (
    <>
    <OwnSessionReview sessionId={sessionId} />
    {photosQ.isError ? <p role="alert">Gallery could not load. <Button variant="outline" onClick={() => void photosQ.refetch()}>Retry</Button></p> : null}
    {photosQ.isPending ? <p role="status">Loading gallery…</p> : null}
    {photosQ.data?.photos?.length ? <PublicSessionGallery photos={photosQ.data.photos} onRetry={() => void photosQ.refetch()} /> : null}
    <section aria-labelledby={headingId} className="mt-12">
      <h2 id={headingId} className="font-display text-xl font-semibold">
        {t("articles.reviews.heading")}
      </h2>
      {reviewsQ.data?.pages?.[0]?.aggregateRating?.reviewCount && reviewsQ.data.pages[0].aggregateRating.ratingValue != null ? (
        <p data-testid="article-verified-rating" className="mt-2 text-sm text-amber-200">
          ★ {reviewsQ.data.pages[0].aggregateRating.ratingValue.toFixed(1)} / 5 · {reviewsQ.data.pages[0].aggregateRating.reviewCount} QR-verified public reviews
        </p>
      ) : null}
      {body}
    </section>
    </>
  );
}
