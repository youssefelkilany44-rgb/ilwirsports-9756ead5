/**
 * Spec 036 — public, editorial reading surface on the review deep link.
 * Draws ONLY on getRecapPublicData, which already enforces public visibility
 * and consent/QR checks. Never derives a public story from private roster data.
 */
import { ArrowDown, ArrowUpRight, BookOpen, CalendarDays, MapPin, ShieldCheck, Star } from "lucide-react";
import { formatMytLabel } from "@/lib/session-review/window";
import { recapStoryView, type RecapStorySummary } from "@/lib/recap-story";
import { renderMd, withoutRepeatedArticleTitle } from "@/lib/article-markdown";
import { AdSlot } from "@/components/ads/AdSlot";
import { adsEnabled, adsReviewMode } from "@/lib/ads-config";
import { ReviewStoreSpotlight } from "@/components/reviews/ReviewStoreSpotlight";
import type { ReviewStoreHighlight } from "@/lib/review-store-products";

export type PublicReviewReadingData = {
  session: {
    title: string;
    start_at?: string | null;
    end_at?: string | null;
    venue_name?: string | null;
    city?: string | null;
  };
  writeUp?: string | null;
  photoCount?: number | null;
  reviews?: Array<{ id: string; review_text: string; stars: number }>;
  story?: RecapStorySummary | null;
};

export function SessionReviewPublicReader({
  sessionId,
  sessionTitle,
  recap,
  publicArticle,
  storeProducts = [],
  adSlotId,
  loading = false,
}: {
  sessionId: string;
  sessionTitle: string;
  recap?: PublicReviewReadingData | null;
  publicArticle?: { title: string; body_md?: string | null; hero_url?: string | null; author_byline?: string | null } | null;
  storeProducts?: readonly ReviewStoreHighlight[];
  adSlotId?: string | null;
  loading?: boolean;
}) {
  const story = recap ? recapStoryView(recap.story) : null;
  const start = formatMytLabel(recap?.session.start_at);
  const end = formatMytLabel(recap?.session.end_at);
  const venue = [recap?.session.venue_name, recap?.session.city].filter(Boolean).join(" · ");
  const writeUp = recap?.writeUp?.trim() || "";
  const verified = (recap?.reviews ?? []).filter((r) => r.review_text?.trim()).slice(0, 2);

  return (
    <article
      aria-label="Public session story"
      data-testid="session-review-public-reader"
      className="relative mx-auto mb-8 max-w-3xl overflow-hidden rounded-[2rem] border border-gold/30 bg-gradient-to-br from-onyx via-card/80 to-emerald-core/10 shadow-emerald-soft"
    >
      <div className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full bg-gold/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-20 -left-20 h-56 w-56 rounded-full bg-emerald-glow/10 blur-3xl" aria-hidden="true" />
      <div className="relative space-y-6 p-5 sm:p-8">
        <header className="space-y-4">
          <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
            <BookOpen className="h-4 w-4" aria-hidden /> The ILWIR matchday journal
          </p>
          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-pearl sm:text-5xl">
            {recap?.session.title || sessionTitle}
          </h2>
          <div
            aria-hidden="true"
            className="relative h-24 overflow-hidden rounded-2xl border border-gold/20 bg-gradient-to-r from-emerald-950/40 via-emerald-900/20 to-black/40 shadow-inner motion-safe:transition-transform motion-safe:duration-500 motion-safe:hover:[transform:perspective(680px)_rotateX(7deg)]"
          >
            <svg viewBox="0 0 560 120" preserveAspectRatio="xMidYMid meet" className="h-full w-full fill-none stroke-emerald-glow/40" xmlns="http://www.w3.org/2000/svg">
              <rect x="18" y="12" width="524" height="96" rx="6" strokeWidth="1.5" />
              <line x1="280" y1="12" x2="280" y2="108" strokeWidth="1.5" />
              <circle cx="280" cy="60" r="22" strokeWidth="1.5" />
              <rect x="18" y="35" width="69" height="50" strokeWidth="1.5" />
              <rect x="473" y="35" width="69" height="50" strokeWidth="1.5" />
              <circle cx="280" cy="60" r="4" className="fill-gold stroke-gold" />
              <path d="M18 12 L280 60 L542 12 M18 108 L280 60 L542 108" className="stroke-gold/15" />
            </svg>
            <div className="absolute bottom-2 right-3 text-[9px] font-bold uppercase tracking-[0.2em] text-gold/70">
              ILWIR MATCHDAY
            </div>
          </div>
          <p className="max-w-2xl text-sm leading-7 text-mist sm:text-base">
            A public place to revisit the session, read its verified highlights, and share an honest review.
            The story is separate from attendance verification and personal feedback.
          </p>
          <div className="flex flex-wrap gap-2 text-xs text-pearl/90">
            {start && <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-2"><CalendarDays className="h-4 w-4" aria-hidden />{start}</span>}
            {venue && <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2"><MapPin className="h-4 w-4" aria-hidden />{venue}</span>}
          </div>
        </header>

        <div className="h-px bg-gradient-to-r from-gold/50 via-emerald-glow/25 to-transparent" aria-hidden="true" />

        {recap ? (
          <section aria-labelledby="matchday-report-heading" className="space-y-3">
            <h3 id="matchday-report-heading" className="font-display text-xl font-bold text-pearl">
              The matchday report
            </h3>
            {writeUp ? (
              <p className="whitespace-pre-line break-words text-sm leading-8 text-pearl/85 sm:text-base">{writeUp}</p>
            ) : (
              <p className="text-sm leading-7 text-mist">
                The session has a public recap, but its host has not added a written match report yet.
                You can still explore the verified recap and share your own experience below.
              </p>
            )}
            {end && <p className="text-xs text-mist">Session finished: {end}</p>}
          </section>
        ) : (
          <section role="status" className="space-y-2 text-sm leading-7 text-mist">
            {loading
              ? "Loading the public matchday report…"
              : "A public matchday report is not available for this session. The review form below remains separate; private session details are not published here."}
          </section>
        )}

        {story?.kind === "public" && publicArticle?.body_md?.trim() && (
          <section aria-labelledby="session-full-article-heading" data-testid="inline-session-article"
            className="space-y-4 rounded-2xl border border-gold/20 bg-black/25 p-4 sm:p-6">
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold">
                The complete session article
              </p>
              <h3 id="session-full-article-heading" className="font-display text-2xl font-bold leading-snug text-pearl sm:text-3xl">
                {publicArticle.title}
              </h3>
              {publicArticle.author_byline && (
                <p className="text-xs text-mist">By {publicArticle.author_byline}</p>
              )}
            </div>
            {publicArticle.hero_url && /^https:\/\//i.test(publicArticle.hero_url) && (
              <img
                src={publicArticle.hero_url}
                alt={`Editorial image for ${publicArticle.title}`}
                loading="lazy"
                decoding="async"
                className="aspect-[16/9] w-full rounded-xl object-cover"
              />
            )}
            <div
              className="ilwir-reading-content max-w-none text-sm sm:text-base"
              // renderMd escapes markup and strips internal session-facts markers.
              dangerouslySetInnerHTML={{ __html: renderMd(withoutRepeatedArticleTitle(publicArticle.body_md, publicArticle.title)) }}
            />
          </section>
        )}

        {adSlotId && adsEnabled() && !adsReviewMode() && (
          <AdSlot allowPublicReviewArticle slotId={adSlotId} paddingX={0} className="my-12" />
        )}

        {verified.length > 0 && (
          <section aria-labelledby="verified-voices-heading" className="space-y-3">
            <h3 id="verified-voices-heading" className="inline-flex items-center gap-2 font-display text-lg font-bold text-pearl">
              <ShieldCheck className="h-5 w-5 text-emerald-glow" aria-hidden />
              Verified player voices
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {verified.map((review) => (
                <blockquote key={review.id} className="rounded-2xl border border-emerald-glow/20 bg-black/25 p-4">
                  <p className="mb-2 flex gap-1 text-gold" aria-label={`${review.stars} out of 5 stars`}>
                    {Array.from({ length: Math.max(0, Math.min(5, review.stars)) }, (_, index) => (
                      <Star key={index} className="h-3.5 w-3.5 fill-current" aria-hidden />
                    ))}
                  </p>
                  <p className="break-words text-sm leading-7 text-pearl/85">{review.review_text}</p>
                </blockquote>
              ))}
            </div>
          </section>
        )}

        <ReviewStoreSpotlight products={storeProducts} />

        <nav aria-label="Session reading links" className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
          {recap && (
            <a
              href={`/sessions/${encodeURIComponent(sessionId)}/recap`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold/35 bg-gold/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              View the session recap <ArrowUpRight className="h-4 w-4" aria-hidden />
            </a>
          )}
          {story?.kind === "public" && (
            <a
              href={story.url}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-emerald-glow transition-colors hover:bg-emerald-glow/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              Read the full article <BookOpen className="h-4 w-4" aria-hidden />
            </a>
          )}
          <a
            href="#leave-review"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-glow px-4 py-3 text-xs font-bold uppercase tracking-wider text-onyx transition-transform motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            Share your review <ArrowDown className="h-4 w-4" aria-hidden />
          </a>
        </nav>
        {story?.kind === "public" && story.noindex && (
          <p className="text-xs leading-5 text-mist">The full article is available to read but has not met the public search-indexing gate.</p>
        )}
      </div>
    </article>
  );
}
