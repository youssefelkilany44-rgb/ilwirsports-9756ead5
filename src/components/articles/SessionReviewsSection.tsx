import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { listPublicSessionReviews } from "@/lib/session-reviews.functions";

const PAGE_SIZE = 10;

type ArticleReviewRow = {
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

function starGlyphs(stars: number): { filled: string; empty: string; label: string } {
  const safe = Math.min(5, Math.max(0, Math.round(stars)));
  return {
    filled: "★".repeat(safe),
    empty: "☆".repeat(5 - safe),
    label: `${safe} out of 5 stars`,
  };
}

function displayName(row: ArticleReviewRow): string {
  if (row.reviewer_kind === "guest") return row.guest_name?.trim() || "Guest";
  return "Player";
}

function formatDate(value: string): string | null {
  const time = Date.parse(value);
  return Number.isFinite(time) ? dateFormat.format(new Date(time)) : null;
}

/**
 * FR-023 — the Reviews section under a session article on /blog/<slug>.
 *
 * Reads the public reviews through `listPublicSessionReviews`, which already
 * keeps only visible, consented rows of a public session. Newest first, 10 at a
 * time. Read-only for everyone; the review link appears only after the session
 * has ended. The aggregate rating the server returns is deliberately not shown
 * here (spec 022 FR-073).
 */
export function SessionReviewsSection({ sessionId, sessionSlug, sessionEnded }: Props) {
  const listFn = useServerFn(listPublicSessionReviews);
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const reviewsQ = useQuery({
    queryKey: ["session-article-reviews", sessionId],
    queryFn: async () => {
      const result = await listFn({ data: { session_id: sessionId } });
      return result ?? null;
    },
  });

  const headingId = "session-article-reviews-heading";

  let body;
  if (reviewsQ.isPending) {
    body = (
      <>
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Loading reviews…
        </p>
        <div aria-hidden="true" className="mt-3 space-y-3">
          <div className="h-20 rounded-xl bg-card/60 motion-safe:animate-pulse" />
          <div className="h-20 rounded-xl bg-card/60 motion-safe:animate-pulse" />
        </div>
      </>
    );
  } else if (reviewsQ.isError) {
    body = (
      <div
        role="alert"
        className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
      >
        <span>Reviews could not load right now.</span>
        <button
          type="button"
          onClick={() => void reviewsQ.refetch()}
          className="inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground"
        >
          Try again
        </button>
      </div>
    );
  } else {
    const rows = ((reviewsQ.data?.reviews ?? []) as ArticleReviewRow[])
      .slice()
      .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));

    if (rows.length === 0) {
      body = (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">No reviews yet.</p>
          {sessionEnded && sessionSlug ? (
            <p>
              <Link
                to="/session/$slug/review"
                params={{ slug: sessionSlug }}
                className="inline-flex min-h-[44px] items-center text-sm text-emerald-glow underline underline-offset-4"
              >
                Played in this session? Leave the first review
              </Link>
            </p>
          ) : null}
        </div>
      );
    } else {
      const shown = rows.slice(0, shownCount);
      body = (
        <>
          <ul className="mt-4 space-y-3">
            {shown.map((row) => {
              const stars = starGlyphs(row.stars);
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
                    <span className="text-sm font-medium text-foreground">{displayName(row)}</span>
                    {row.verified_attendance === true ? (
                      <span className="rounded-full border border-emerald-glow/40 px-2 py-0.5 text-xs text-emerald-glow">
                        Verified attendee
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
          {shown.length < rows.length ? (
            <button
              type="button"
              onClick={() => setShownCount((count) => count + PAGE_SIZE)}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground"
            >
              Show more reviews
            </button>
          ) : null}
        </>
      );
    }
  }

  return (
    <section aria-labelledby={headingId} className="mt-12">
      <h2 id={headingId} className="font-display text-xl font-semibold">
        Reviews
      </h2>
      {body}
    </section>
  );
}
