/**
 * Spec 036 — public, editorial reading surface on the review deep link.
 * Draws ONLY on getRecapPublicData, which already enforces public visibility
 * and consent/QR checks. Never derives a public story from private roster data.
 */
import { ArrowUpRight, BookOpen, CalendarDays, MapPin, ShieldCheck, Star } from "lucide-react";
import { formatMytLabel } from "@/lib/session-review/window";
import { recapStoryView, type RecapStorySummary } from "@/lib/recap-story";
import { renderMd, withoutRepeatedArticleTitle } from "@/lib/article-markdown";
import { AdSlot } from "@/components/ads/AdSlot";
import { adsEnabled, adsReviewMode } from "@/lib/ads-config";
import { ReviewStoreSpotlight } from "@/components/reviews/ReviewStoreSpotlight";
import type { ReviewStoreHighlight } from "@/lib/review-store-products";
import type { PublicMatchdayFacts } from "@/lib/session-review/public-matchday-facts";
import { presentEndedSessionTemplate } from "@/lib/session-review/historical-article";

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
  publicFacts?: PublicMatchdayFacts | null;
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

        {recap?.publicFacts && (
          <section data-testid="public-session-facts" aria-labelledby="public-session-facts-heading"
            className="space-y-4 rounded-2xl border border-gold/25 bg-gradient-to-br from-black/45 to-emerald-950/25 p-4 sm:p-6">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-gold">Matchday in numbers</p>
              <h3 id="public-session-facts-heading" className="mt-1 font-display text-xl font-bold text-pearl">
                Who joined and who checked in
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-mist">
                Joined places are registrations, not proof of attendance. Verified check-ins are recorded separately.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "Players joined", value: recap.publicFacts.joined_count },
                { label: "Verified check-ins", value: recap.publicFacts.verified_count },
                { label: "Host's completed sessions", value: recap.publicFacts.hosted_completed },
                { label: "Earlier games at venue", value: recap.publicFacts.venue_prior_completed },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-gold/20 bg-black/35 px-3 py-4 text-center shadow-[inset_0_1px_0_rgba(253,230,138,0.09)]">
                  <strong className="block font-display text-2xl font-black tabular-nums text-amber-300 sm:text-3xl">
                    {stat.value === null ? "—" : stat.value}
                  </strong>
                  <span className="mt-1 block text-[10px] font-semibold leading-4 text-mist">{stat.label}</span>
                </div>
              ))}
            </div>
            {recap.publicFacts.public_reviewers?.length > 0 && (
              <div data-testid="consented-verified-reviewer-photos"
                className="rounded-xl border border-white/10 bg-black/30 p-3">
                <h4 className="text-xs font-bold text-pearl">Verified players who shared a public review</h4>
                <p className="mt-1 text-[11px] leading-5 text-mist">
                  Only players who agreed to show their review and have public profiles appear here.
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {recap.publicFacts.public_reviewers.map((player, index) => (
                    <div key={index} className="flex max-w-[130px] min-w-0 flex-col items-center gap-1.5 text-center">
                      {player.avatar_url ? (
                        <img src={player.avatar_url} alt={"Public profile photo of " + player.name}
                          width={44} height={44} loading="lazy" decoding="async"
                          className="h-11 w-11 rounded-full border-2 border-emerald-300/50 object-cover" />
                      ) : (
                        <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-full border border-gold/40 bg-gold/15 font-bold text-gold">
                          {player.name[0] ?? "P"}
                        </span>
                      )}
                      <span className="max-w-full truncate text-[11px] font-medium text-pearl">{player.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {recap.publicFacts.host ? (
              <div className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                {recap.publicFacts.host.avatar_url ? (
                  <img src={recap.publicFacts.host.avatar_url}
                    alt={`Public profile photo for ${recap.publicFacts.host.name}`}
                    width={44} height={44} loading="lazy" decoding="async"
                    className="h-11 w-11 shrink-0 rounded-full border border-gold/40 object-cover" />
                ) : <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-gold/40 bg-gold/10 font-bold text-gold">
                  {recap.publicFacts.host.name[0] ?? "H"}
                </span>}
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.15em] text-mist">Hosted by</span>
                  <strong className="block truncate text-sm text-pearl">{recap.publicFacts.host.name}</strong>
                </div>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-mist">The host's public profile isn't available for this recap.</p>
            )}
            <div className="space-y-2 border-t border-gold/15 pt-4">
              <h4 className="text-sm font-bold text-pearl">What players needed to bring and how they joined</h4>
              {recap.publicFacts.host_instructions && (
                <p className="whitespace-pre-line break-words text-xs leading-6 text-pearl/80">
                  {recap.publicFacts.host_instructions}
                </p>
              )}
              <p className="text-xs leading-6 text-mist">
                {recap.publicFacts.fee_cents === 0
                  ? "This was a free session."
                  : recap.publicFacts.fee_cents !== null && recap.publicFacts.currency
                    ? `The host listed a fee of ${recap.publicFacts.currency} ${(recap.publicFacts.fee_cents / 100).toFixed(2)}. Follow the original session's approved payment instructions.`
                    : "Confirm the original session's host instructions for payment and equipment."}
              </p>
              <p className="text-xs leading-6 text-mist">
                On ILWIR SPORTS, the check-in QR window ran from 30 minutes before kickoff until session end.
                Reviews afterward earn their own XP; verified attendance requires accepted proof.
              </p>
              <a href={`/sessions/${encodeURIComponent(sessionId)}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-gold/40 px-4 text-xs font-bold text-gold hover:bg-gold/10">
                See the original session details <ArrowUpRight className="ml-2 h-4 w-4" aria-hidden />
              </a>
            </div>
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
              dangerouslySetInnerHTML={{ __html: renderMd(presentEndedSessionTemplate(withoutRepeatedArticleTitle(publicArticle.body_md, publicArticle.title), recap?.publicFacts)) }}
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

      </div>
    </article>
  );
}


/** A76 — one set of story links, placed after the review action in the route. */
export function SessionReviewReadingLinks({
  sessionId,
  recap,
}: {
  sessionId: string;
  recap?: PublicReviewReadingData | null;
}) {
  const story = recap ? recapStoryView(recap.story) : null;
  if (!recap && story?.kind !== "public") return null;
  return (
    <nav aria-label="Session reading links" className="mt-8 flex flex-wrap gap-3 border-t border-white/15 pt-5">
      {recap && <a href={`/sessions/${encodeURIComponent(sessionId)}/recap`}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold/35 bg-gold/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/20 focus-visible:ring-2 focus-visible:ring-gold">
        View the session recap <ArrowUpRight className="h-4 w-4" aria-hidden />
      </a>}
      {story?.kind === "public" && <a href={story.url}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-emerald-glow hover:bg-emerald-glow/20 focus-visible:ring-2 focus-visible:ring-emerald-glow">
        Read the full article <BookOpen className="h-4 w-4" aria-hidden />
      </a>}
    </nav>
  );
}
