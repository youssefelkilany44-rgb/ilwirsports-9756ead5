import { OwnSessionReview } from "@/components/reviews/OwnSessionReview";
import { useSessionPublicRefresh } from "@/hooks/use-session-public-refresh";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Crown,
  Shield,
  Flame,
  HandHeart,
  TrendingUp,
  Users,
  Calendar,
  ArrowRight,
  Star,
  Share2,
} from "lucide-react";
import { openWhatsAppShare } from "@/lib/external-open";
import { supabase } from "@/integrations/supabase/client";
import { getSessionMvpAwards, type MvpCategory } from "@/lib/mvp.functions";
import { formatSessionRangeLong } from "@/lib/format-datetime";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useAuth } from "@/lib/auth";
import { APP_ORIGIN } from "@/lib/routes";
import { jsonLdScript } from "@/lib/seo-jsonld";
import { getRecapPublicData } from "@/lib/session-reviews.functions";
import {
  recapIndexDecision,
  recapAggregateRating,
  recapStructuredRating,
  recapSportsEventJsonLd,
  recapRobots,
} from "@/lib/recap-seo";
import { RecapReviewsBlock } from "@/components/reviews/RecapReviewsBlock";
import { RecapStoryLink } from "@/components/reviews/RecapStoryLink";
import { SessionWrapupCard } from "@/components/sessions/SessionWrapupCard";
import { RecapXpActivity } from "@/components/reviews/RecapXpActivity";
import { PublicSessionGallery } from "@/components/reviews/PublicSessionGallery";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,179}$/;

const CATEGORY_META: Record<
  MvpCategory,
  { label: string; icon: any; tone: string; tagline: string }
> = {
  mvp: {
    label: "Session MVP",
    icon: Crown,
    tone: "from-gold/40 via-amber-300/20 to-transparent border-gold/70 text-gold",
    tagline: "Carried the session with conviction.",
  },
  leadership: {
    label: "Leadership",
    icon: Shield,
    tone: "from-emerald-core/30 via-emerald-glow/10 to-transparent border-emerald-core/60 text-emerald-glow",
    tagline: "Set the tone for everyone on the pitch.",
  },
  workrate: {
    label: "Workrate",
    icon: Flame,
    tone: "from-rose-400/25 via-amber-300/10 to-transparent border-rose-400/50 text-rose-200",
    tagline: "Never stopped running.",
  },
  respect: {
    label: "Respect",
    icon: HandHeart,
    tone: "from-sky-400/25 via-emerald-glow/10 to-transparent border-sky-400/50 text-sky-200",
    tagline: "Brought adab to every interaction.",
  },
  most_improved: {
    label: "Most Improved",
    icon: TrendingUp,
    tone: "from-violet-400/25 via-emerald-glow/10 to-transparent border-violet-400/50 text-violet-200",
    tagline: "Leveled up visibly this session.",
  },
  brotherhood: {
    label: "Brotherhood",
    icon: Users,
    tone: "from-emerald-glow/25 via-gold/10 to-transparent border-emerald-glow/50 text-emerald-glow",
    tagline: "Held the circle together.",
  },
};

export const Route = createFileRoute("/sessions_/$sessionId/recap")({
  beforeLoad: async ({ params }) => {
    if (!UUID_RE.test(params.sessionId) && !SLUG_RE.test(params.sessionId)) {
      throw redirect({ to: "/sessions" });
    }
    // T144 — the recap is publicly readable, because a page only a signed-in
    // player can open can never be indexed, and the whole point of the
    // index/noindex threshold is that an earned recap reaches search. What was
    // behind sign-in — MVP awards and XP — stays behind sign-in on the page.
  },
  loader: async ({ params }) => {
    const data = await getRecapPublicData({ data: { session_id: params.sessionId } });
    if (!data) return null;
    // Keep existing UUID links working, but use the unique, readable session slug
    // as the public recap URL. No private recap is redirected or exposed.
    if (data.session.slug && params.sessionId !== data.session.slug) {
      throw redirect({ to: "/sessions/$sessionId/recap", params: { sessionId: data.session.slug }, replace: true });
    }
    // Verified rating and SEO exclude unverified approved member/guest feedback.
    // Phase C review (Major): index only an eligible session (public, ended, not cancelled,
    // not QA) that also clears the content threshold; otherwise noindex and no rating.
    const threshold = recapIndexDecision({
      verifiedReviews: data.reviews.filter((r) => r.verified_attendance === true && r.reviewer_kind === "verified").length,
      writeUpWords: data.writeUpWords,
      photos: data.photoCount,
    });
    const decision = data.indexEligible ? threshold : { ...threshold, indexable: false };
    const verifiedForRecap = data.reviews.filter((r) => r.verified_attendance && r.reviewer_kind === "verified").map((r) => ({
      stars: r.stars,
      reviewerKind: "verified" as const,
    }));
    // The page shows the verified rating next to the reviews it is computed from.
    const pageRating = recapAggregateRating(verifiedForRecap);
    // Structured data carries the rating only when the recap is indexable.
    const structuredRating = recapStructuredRating(decision, verifiedForRecap);
    return { ...data, decision, pageRating, structuredRating };
  },
  head: ({ loaderData, params }) => {
    const url = `${APP_ORIGIN}/sessions/${encodeURIComponent(loaderData?.session.slug ?? params.sessionId)}/recap`;
    if (!loaderData) {
      return {
        meta: [{ title: "Session Recap — ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
      };
    }
    const title = `${loaderData.session.title} — recap | ILWIR`;
    const description = loaderData.writeUp
      ? loaderData.writeUp.slice(0, 160)
      : `What players said about ${loaderData.session.title}.`;
    const ld = recapSportsEventJsonLd({
      name: loaderData.session.title,
      startDate: loaderData.session.start_at,
      endDate: loaderData.session.end_at,
      url,
      venueName: loaderData.session.venue_name,
      city: loaderData.session.city,
      reviewCount: loaderData.structuredRating?.reviewCount ?? 0,
      ratingValue: loaderData.structuredRating?.ratingValue ?? 0,
    });
    return {
      meta: [
        { title },
        { name: "description", content: description },
        // The robots value comes from the decision, never a constant: a hard
        // -coded noindex would make the threshold meaningless, and a hard-coded
        // index would publish every thin recap.
        { name: "robots", content: recapRobots(loaderData.decision) },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary" },
        { property: "og:url", content: url },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [jsonLdScript(ld)],
    };
  },
  component: RecapPage,
});

/** No public recap for this id (private, unknown, or not found). Nothing here is indexable. */
function RecapNotAvailable({ sessionId }: { sessionId: string }) {
  return (
    <div className="min-h-screen bg-background px-5 py-10 text-pearl">
      <p role="status" className="text-sm text-mist">
        This recap is not available.
      </p>
      <Link
        to="/sessions/$sessionId"
        params={{ sessionId }}
        className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold"
      >
        Back to session
      </Link>
    </div>
  );
}

function RecapPage() {
  const { sessionId } = Route.useParams();
  const { reduced } = useMotionPreference();

  const fetchAwards = useServerFn(getSessionMvpAwards);
  const router = useRouter();
  // The recap body renders from the loader, so the server HTML carries the write-up,
  // the verified reviews and the rating, not a spinner.
  const initialData = Route.useLoaderData();
  const refreshPublic = useServerFn(getRecapPublicData);
  const publicQ = useQuery({ queryKey: ["recap-public-live", initialData?.session.id ?? sessionId],
    enabled: !!initialData, queryFn: () => refreshPublic({ data: { session_id: initialData?.session.id ?? sessionId } }),
    refetchInterval: 60_000, refetchOnWindowFocus: true });
  const live = publicQ.data;
  const loaderData = initialData && live ? { ...initialData, ...live, pageRating: live.aggregateRating.ratingValue == null ? null : { ...live.aggregateRating, ratingValue: live.aggregateRating.ratingValue } } : initialData;
  useSessionPublicRefresh(initialData?.session.id ?? sessionId);
  const actualSessionId = loaderData?.session.id ?? sessionId;

  // T144 — awards and XP stay behind sign-in. The recap itself is public;
  // who won MVP is not.
  const { user: authUser } = useAuth();
  const awardsQ = useQuery({
    queryKey: ["mvp-awards", actualSessionId],
    enabled: !!authUser?.id && !!loaderData,
    queryFn: () => fetchAwards({ data: { session_id: actualSessionId } }),
  });

  if (!loaderData) {
    return <RecapNotAvailable sessionId={sessionId} />;
  }

  const s = loaderData.session;
  const matchEnded = !!s.end_at && Date.parse(s.end_at) <= Date.now() && s.status !== "cancelled";
  const mvpClosesAt = s.mvp_voting_closes_at;
  const votingStillOpen = !!mvpClosesAt && Date.parse(mvpClosesAt) > Date.now() && !s.mvp_resolved_at;
  const awardsLoading = !!authUser?.id && awardsQ.isLoading;
  const awards = ((awardsQ.data as any)?.awards ?? []) as Array<any>;
  const mvpAwards = awards.filter((a) => a.category === "mvp");
  const rest = awards.filter((a) => a.category !== "mvp");

  const isTied = mvpAwards.length > 1;

  const totalXp = awards.reduce(
    (sum, a) => sum + (a.category === "mvp" ? a.xp ?? 0 : 0),
    0,
  );

  return (
    <>
      <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+3rem)]">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/85 px-5 py-3 backdrop-blur-xl">
          <BackButton fallbackTo={`/sessions/${actualSessionId}`} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
              Recap
            </p>
            <h1 className="truncate font-display text-base font-bold text-pearl">
              {s?.title ?? "Session"}
            </h1>
          </div>
        </header>

        <main className="mx-auto max-w-2xl space-y-6 px-5 py-6">
          {/* MVP crown slide(s) — supports tied #1 winners */}
          <motion.section
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 22 }}
            className="relative overflow-hidden rounded-[2rem] border border-gold/60 bg-gradient-to-br from-gold/25 via-onyx to-onyx p-6 shadow-emerald-soft backdrop-blur-xl"
          >
            <div
              className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold/20 blur-3xl"
              aria-hidden
            />
            <div
              className="absolute -bottom-20 -left-10 h-44 w-44 rounded-full bg-emerald-core/15 blur-3xl"
              aria-hidden
            />

            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
                {isTied ? `${mvpAwards.length}-way tie · Session MVP` : "Session MVP"}
              </p>
              {isTied && (
                <span className="rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                  Co-MVPs
                </span>
              )}
            </div>

            {awardsLoading ? (
              <p className="mt-4 text-sm text-mist">Loading awards…</p>
            ) : mvpAwards.length === 0 ? (
              <p className="mt-4 text-sm text-mist">
                {votingStillOpen && mvpClosesAt
                  ? `No official MVP yet. Voting closes ${new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(mvpClosesAt))} MYT. The system selects the winner after voting closes.`
                  : mvpClosesAt
                    ? "MVP voting has closed. Awaiting automatic settlement and the official result."
                    : "No official MVP selected. Voting is managed by the session-wide 48-hour ballot, not a manual host award."}
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {mvpAwards.map((mvp, idx) => (
                  <motion.li
                    key={mvp.id}
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      delay: 0.15 + idx * 0.08,
                      type: "spring",
                      stiffness: 180,
                      damping: 18,
                    }}
                    className="rounded-2xl border border-gold/40 bg-onyx/50 p-4"
                  >
                    <div className="flex items-center gap-4">
                      <motion.div
                        initial={reduced ? { opacity: 0 } : { scale: 0.6, rotate: -8, opacity: 0 }}
                        animate={{ scale: 1, rotate: 0, opacity: 1 }}
                        transition={{
                          delay: 0.2 + idx * 0.08,
                          type: "spring",
                          stiffness: 180,
                          damping: 14,
                        }}
                        className="relative grid h-16 w-16 place-items-center rounded-2xl border border-gold/70 bg-onyx/70"
                      >
                        <Crown className="h-8 w-8 text-gold drop-shadow-[0_0_24px_rgba(212,175,75,0.9)]" />
                        {isTied && (
                          <span className="absolute -bottom-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full border border-gold/70 bg-onyx px-1 text-[9px] font-bold text-gold">
                            #{idx + 1}
                          </span>
                        )}
                      </motion.div>
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate font-display text-2xl font-bold text-pearl">
                          {mvp.profile?.display_name ?? "Player"}
                        </h2>
                        <p className="mt-0.5 text-xs text-mist">
                          Awarded {new Date(mvp.created_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    {mvp.reason && (
                      <p className="mt-3 rounded-xl border border-gold/25 bg-onyx/40 p-3 text-sm italic leading-relaxed text-pearl/95">
                        "{mvp.reason}"
                      </p>
                    )}
                    <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                      <DiamondIcon className="h-3 w-3" />{mvp.xp == null ? "Winner XP ledger unavailable" : `+${mvp.xp} XP recorded`}
                    </div>
                  </motion.li>
                ))}
              </ul>
            )}
          </motion.section>

          {/* The same protected, live MVP ballot/tally as the session review page.
              Public recap stays readable; guests never get private player profiles or vote controls. */}
          {matchEnded ? (
            authUser?.id ? (
              <section aria-label="Session MVP voting" data-testid="recap-mvp-voting">
                <SessionWrapupCard sessionId={actualSessionId} status="completed" />
              </section>
            ) : (
              <p className="rounded-2xl border border-border/60 bg-card/60 p-4 text-sm text-mist">
                MVP voting is open only to the host and joined players. Sign in to see the public tally; private player profiles stay protected.
              </p>
            )
          ) : null}

          {/* Award breakdown */}
          <motion.section
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl"
          >
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
                  MVP awards &amp; recognitions
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-pearl">
                  {awards.length} {awards.length === 1 ? "recognition" : "recognitions"}
                </h3>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-[0.22em] text-mist">Official MVP winner XP</p>
                <p className="font-display text-2xl font-bold text-gold">+{totalXp}</p>
              </div>
            </div>

            {awardsLoading ? (
              <p className="mt-4 text-sm text-mist">Loading awards…</p>
            ) : awards.length === 0 ? (
              <p className="mt-4 text-sm text-mist">No official MVP award has been recorded yet. Winner XP appears after the vote is settled; joining, voting and review XP are listed separately below.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {[...mvpAwards, ...rest].map((a, i) => {
                  const meta = CATEGORY_META[a.category as MvpCategory];
                  const Icon = meta.icon;
                  return (
                    <motion.li
                      key={a.id}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.15 + i * 0.05 }}
                      className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-br p-3 ${meta.tone}`}
                    >
                      <div className="grid h-10 w-10 place-items-center rounded-xl border border-current/40 bg-onyx/60">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-bold uppercase tracking-[0.22em] opacity-90">
                          {meta.label}
                        </p>
                        <p className="truncate font-display text-sm font-bold text-pearl">
                          {a.profile?.display_name ?? "Player"}
                        </p>
                      </div>
                      <span className="rounded-full border border-current/40 bg-onyx/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em]">
                        {a.xp == null ? "Recognition" : `+${a.xp} XP recorded`}
                      </span>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </motion.section>

          {/* Record actual earned XP separately from official MVP honours.
              A review submission or join is never inferred as verified attendance. */}
          {authUser?.id ? <RecapXpActivity sessionId={actualSessionId} /> : null}

          {/* Highlights — one block per tied #1 winner */}
          {mvpAwards.map((mvp, idx) => {
            const extras = rest.filter((a) => a.user_id === mvp.user_id);
            const lifetimeXp =
              (mvp.xp ?? 0) +
              extras.reduce((s, a) => s + (a.xp ?? 0), 0);
            return (
              <motion.section
                key={`hl-${mvp.id}`}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 + idx * 0.06 }}
                className="rounded-3xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/15 via-onyx/60 to-onyx/60 p-5 backdrop-blur-xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
                    {isTied ? `Highlights · Co-MVP #${idx + 1}` : "Top winner highlights"}
                  </p>
                  <Crown className="h-4 w-4 text-gold" />
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-pearl">
                  {mvp.profile?.display_name ?? "MVP"}
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-pearl/95">
                  <li className="flex items-start gap-2">
                    <DiamondIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-gold" />
                    <span>{CATEGORY_META.mvp.tagline}</span>
                  </li>
                  {extras.map((a) => {
                    const meta = CATEGORY_META[a.category as MvpCategory];
                    const Icon = meta.icon;
                    return (
                      <li key={a.id} className="flex items-start gap-2">
                        <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-glow" />
                        <span>
                          Also earned <strong className="text-pearl">{meta.label}</strong> —{" "}
                          {meta.tagline}
                        </span>
                      </li>
                    );
                  })}
                  <li className="flex items-start gap-2">
                    <TrendingUp className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-glow" />
                    <span>+{lifetimeXp} MVP winner XP recorded</span>
                  </li>
                </ul>
              </motion.section>
            );
          })}

          {/* Session summary */}
          {s && (
            <motion.section
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="rounded-3xl border border-border bg-card/60 p-5"
            >
              <div className="flex items-center gap-2 text-xs text-mist">
                <Calendar className="h-4 w-4" />
                <span>{formatSessionRangeLong(s.start_at, s.end_at)}</span>
              </div>
              {s.venue_name && <p className="mt-1 truncate text-sm text-pearl">{s.venue_name}</p>}
            </motion.section>
          )}

          {/* Write-up and verified reviews: rendered from the loader (SSR body). */}
          {loaderData.writeUp ? (
            <section
              aria-labelledby="recap-writeup-heading"
              className="rounded-3xl border border-border bg-card/60 p-5"
            >
              <h2 id="recap-writeup-heading" className="font-display text-lg font-bold text-pearl">
                The recap
              </h2>
              <p
                dir="auto"
                className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-pearl/95"
              >
                {loaderData.writeUp}
              </p>
            </section>
          ) : null}

          {/* The automatic story, or the honest reason there is no link. Nothing here creates one. */}
          <RecapStoryLink story={loaderData.story} onRetry={() => void router.invalidate()} />

          {/* T065: Rate this session card + WhatsApp share */}
          <section
            aria-labelledby="rate-session-heading"
            className="rounded-3xl border border-emerald-core/30 bg-card/70 p-5 shadow-emerald-soft"
          >
            <div className="flex items-center gap-2">
              <Star className="h-5 w-5 fill-gold text-gold" aria-hidden="true" />
              <h2 id="rate-session-heading" className="font-display text-base font-bold text-pearl">
                Rate this session
              </h2>
            </div>
            <p className="mt-1 text-xs text-mist">
              Played in this match? Share your verified feedback or send the review link to your squad.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {(s as any)?.slug ? (
                <Link
                  to="/session/$slug/review"
                  params={{ slug: (s as any).slug }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-onyx shadow-emerald-soft transition hover:scale-[1.01] active:scale-[0.98]"
                >
                  <Star className="h-3.5 w-3.5 fill-onyx" />
                  Rate this session
                </Link>
              ) : (
                <Link
                  to="/sessions/$sessionId/review"
                  params={{ sessionId }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-onyx shadow-emerald-soft transition hover:scale-[1.01] active:scale-[0.98]"
                >
                  <Star className="h-3.5 w-3.5 fill-onyx" />
                  Rate this session
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  const targetSlug = (s as any)?.slug || sessionId;
                  const reviewUrl = `https://ilwirsports.app/session/${targetSlug}/review`;
                  const shareText = `⭐ Rate our session "${s?.title ?? "Session"}":\n${reviewUrl}\n\n_No ego. Just ILWIR._`;
                  openWhatsAppShare(shareText, { context: "session_review_share" });
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-emerald-glow/40 bg-card px-4 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-emerald-glow transition hover:bg-emerald-glow/10 active:scale-[0.98]"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share review link
              </button>
            </div>
          </section>

          <OwnSessionReview sessionId={actualSessionId} />
          <PublicSessionGallery photos={loaderData.publicPhotos} onRetry={() => void publicQ.refetch()} />
          <RecapReviewsBlock
            reviews={loaderData.reviews}
            rating={loaderData.pageRating}
            onModerated={() => void router.invalidate()}
          />

          {/* CTA */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: actualSessionId }}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-card px-5 py-3 text-sm font-bold uppercase tracking-[0.2em] text-pearl"
            >
              Back to session
            </Link>
            <Link
              to="/sessions"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow px-5 py-3 text-sm font-bold uppercase tracking-[0.2em] text-onyx"
            >
              Find next session
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </main>
      </div>
    </>
  );
}
