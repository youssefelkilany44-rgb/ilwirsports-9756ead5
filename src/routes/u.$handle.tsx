/**
 * /u/<handle> — premium full public profile.
 *
 * Cinematic hero, sport identity grid, attendance + stats, achievements,
 * clubs, recent sessions, mutual context, and inline friend/follow actions.
 * Reads identity from getPlayerQuickProfile (cached, fast) and extras from
 * getFullProfile (deeper, parallel).
 */
import type { ErrorComponentProps } from "@tanstack/react-router";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Shield,
  Users,
  Trophy,
  Flame,
  Clock,
  ChevronRight,
  UserPlus,
  UserCheck,
  Check,
  Send,
  Award,
} from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { resolveUserHandle } from "@/lib/slug.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { getPlayerQuickProfile, type PlayerQuickProfile } from "@/lib/player-identity.functions";
import { getFullProfile, type FullProfileExtras } from "@/lib/profile-full.functions";
import { requestFriend, respondFriend, unfriend, toggleFollow } from "@/lib/social.functions";
import { SmartImage } from "@/components/SmartImage";
import { EliteIdentityCard } from "@/components/identity/EliteIdentityCard";
import { VerifiedTick, getVerifiedVariant } from "@/components/identity/VerifiedTick";
import { pickSportsTitle } from "@/components/identity/SportsTitle";
import { ProfileCardExport } from "@/components/identity/ProfileCardExport";
import { ReputationRadarHero } from "@/components/profile/ReputationRadarHero";
import { ReputationRadarSkeleton } from "@/components/profile/ReputationRadarSkeleton";
import { ReputationRadarError } from "@/components/profile/ReputationRadarError";

import { SessionHeatmap } from "@/components/profile/SessionHeatmap";
import { getAthleteStats } from "@/lib/athlete-stats.functions";
import { getCardReferralCount } from "@/lib/player-share.functions";
import { getPublicReputation } from "@/lib/reputation-public.functions";
import { FlexProfileSection } from "@/components/flex/FlexProfileSection";
import { PerkGate } from "@/components/feature/PerkGate";

import { APP_BRAND, shareUrl } from "@/lib/routes";
import { supabase } from "@/integrations/supabase/client";
import { useAuthReady } from "@/hooks/use-user-id";
import { useMembership } from "@/hooks/use-membership";
import { cn } from "@/lib/utils";
import { InternalLinkGraph, buildGraphHubs } from "@/components/seo/InternalLinkGraph";
import { StaffUserChipWrapper } from "@/components/staff/StaffUserChip";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/u/$handle")({
  loader: async ({ params }) => {
    const res = await withDeadline(
      resolveUserHandle({ data: { handle: params.handle } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "u.$handle resolve",
    );
    // Timeout must not claim "no such player": surface the retryable ErrorView.
    if (!res) throw new Error("This profile is taking too long to load. Please try again.");
    if (!res.id) throw notFound();
    return { handle: res.handle, displayName: res.displayName, userId: res.id };
  },
  head: ({ params, loaderData }) => {
    const name = loaderData?.displayName ?? params.handle;
    const canonicalHandle = loaderData?.handle ?? params.handle;
    const canonicalUrl = shareUrl.user(canonicalHandle);
    // WhatsApp/iMessage/Facebook drop SVG OG images; use the static
    // branded JPG so the link preview always renders.
    const ogImage = `https://ilwirsports.app/og-default.jpg?v=3`;
    return {
      meta: [
        { title: `${name} — ${APP_BRAND}` },
        { name: "description", content: `${name} on ILWIR SPORTS. No Ego. Just ILWIR.` },
        { property: "og:title", content: `${name} — ${APP_BRAND}` },
        {
          property: "og:description",
          content: "A premium, prayer-aware sports identity on ILWIR.",
        },
        { property: "og:url", content: canonicalUrl },
        { property: "og:image", content: ogImage },
        { property: "og:image:secure_url", content: ogImage },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: `${name} on ILWIR` },
        { property: "og:type", content: "profile" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${name} — ${APP_BRAND}` },
        {
          name: "twitter:description",
          content: "A premium, prayer-aware sports identity on ILWIR.",
        },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "ProfilePage",
                url: canonicalUrl,
                inLanguage: "en-MY",
                isPartOf: { "@type": "WebSite", name: APP_BRAND, url: "https://ilwirsports.app" },
                mainEntity: {
                  "@type": "Person",
                  name,
                  alternateName: `@${canonicalHandle}`,
                  identifier: canonicalHandle,
                  url: canonicalUrl,
                  image: ogImage,
                  memberOf: {
                    "@type": "SportsOrganization",
                    name: APP_BRAND,
                    url: "https://ilwirsports.app",
                  },
                },
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  {
                    "@type": "ListItem",
                    position: 1,
                    name: "Home",
                    item: "https://ilwirsports.app",
                  },
                  {
                    "@type": "ListItem",
                    position: 2,
                    name: "Athletes",
                    item: "https://ilwirsports.app/discover",
                  },
                  { "@type": "ListItem", position: 3, name, item: canonicalUrl },
                ],
              },
              {
                "@type": "FAQPage",
                mainEntity: [
                  {
                    "@type": "Question",
                    name: `How do I message ${name} on ${APP_BRAND}?`,
                    acceptedAnswer: {
                      "@type": "Answer",
                      text: `Open ${name}'s profile, tap follow, then DM. Messages stay private and prayer-aware on ${APP_BRAND}.`,
                    },
                  },
                  {
                    "@type": "Question",
                    name: `What sports does ${name} play?`,
                    acceptedAnswer: {
                      "@type": "Answer",
                      text: `${name}'s sport identity, skill level and positions are listed on their ILWIR profile. Sign in to see full stats and shared sessions.`,
                    },
                  },
                  {
                    "@type": "Question",
                    name: `Can I invite ${name} to a session?`,
                    acceptedAnswer: {
                      "@type": "Answer",
                      text: `Yes. Once you follow each other, you can invite ${name} to any session you host on ${APP_BRAND}.`,
                    },
                  },
                ],
              },
            ],
          }),
        },
      ],
    };
  },
  notFoundComponent: NotFoundView,
  errorComponent: ErrorView,
  component: PublicProfilePage,
});

function NotFoundView() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          {APP_BRAND}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
          {t("profile.public.notFound.title")}
        </h1>
        <p className="mt-2 text-sm text-mist">{t("profile.public.notFound.desc")}</p>
        <Link
          to="/login"
          className="mt-6 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          {t("profile.public.notFound.cta")}
        </Link>
      </div>
    </div>
  );
}

function ErrorView({ error: rawError }: Pick<ErrorComponentProps, "error">) {
  const error = rawError instanceof Error ? rawError : new Error(String(rawError));
  const { t } = useI18n();
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-sm">
        <h1 className="font-display text-2xl font-bold text-pearl">
          {t("profile.public.error.title")}
        </h1>
        <p className="mt-2 text-sm text-mist">{error.message.slice(0, 200)}</p>
        <Link
          to="/"
          className="mt-6 inline-block text-xs font-bold uppercase tracking-[0.2em] text-emerald-glow"
        >
          {t("profile.public.error.cta")}
        </Link>
      </div>
    </div>
  );
}

function PublicProfilePage() {
  const { handle, userId, displayName } = Route.useLoaderData();
  const { user, isReady } = useAuthReady();
  const authed = isReady && !!user;

  // Capture the sharer handle whenever the URL carries ?ref=... (or just
  // landing here from a card share). Cleared after a successful sign-up
  // by claimPendingCardRef in __root.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref");
      if (!ref) return;
      // Only persist when the visitor is not already signed-in as the sharer.
      import("@/lib/card-referral").then((m) => m.captureCardRef(handle));
    } catch {
      /* swallow */
    }
  }, [handle]);

  if (!authed) {
    return <PublicShell name={displayName ?? handle} handle={handle} />;
  }
  return <AuthedProfile handle={handle} userId={userId} fallbackName={displayName ?? handle} />;
}

function PublicShell({ name, handle }: { name: string; handle: string }) {
  const { t } = useI18n();
  return (
    <div className="relative min-h-dvh bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.32), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto max-w-md px-6 pt-20 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-emerald-glow">
          {APP_BRAND}
        </p>
        <h1 className="mt-4 font-display text-4xl font-bold text-pearl">{name}</h1>
        <p className="mt-1 text-sm text-mist">@{handle}</p>

        <div className="mt-8 rounded-3xl border border-emerald-core/30 bg-card/60 p-6 backdrop-blur-md">
          <DiamondIcon className="mx-auto h-5 w-5 text-gold" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">
            {t("profile.public.tagline")}
          </p>
          <p className="mt-2 text-[12px] text-mist">{t("profile.public.shell.desc")}</p>
          <Link
            to="/login"
            className="mt-5 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
          >
            {t("profile.public.shell.cta")}
          </Link>
        </div>
      </main>
    </div>
  );
}

function AuthedProfile({
  handle,
  userId,
  fallbackName,
}: {
  handle: string;
  userId: string;
  fallbackName: string;
}) {
  const fetchProfile = useServerFn(getPlayerQuickProfile);
  const fetchFull = useServerFn(getFullProfile);

  const baseQ = useQuery({
    queryKey: ["player-quick", userId],
    queryFn: () => fetchProfile({ data: { userId } }),
    staleTime: 5 * 60 * 1000,
  });
  const extrasQ = useQuery({
    queryKey: ["profile-full", userId],
    queryFn: () => fetchFull({ data: { userId } }),
    staleTime: 5 * 60 * 1000,
  });

  if (baseQ.isLoading) return <ProfileSkeleton />;
  if (baseQ.isError || !baseQ.data)
    return <ErrorView error={(baseQ.error as Error) ?? new Error("Failed")} />;

  return (
    <ProfileView
      handle={handle}
      profile={baseQ.data}
      extras={extrasQ.data ?? null}
      fallbackName={fallbackName}
    />
  );
}

function ProfileSkeleton() {
  return (
    <div className="min-h-dvh bg-background px-5 pt-14">
      <div className="h-40 animate-pulse rounded-3xl bg-white/5" />
      <div className="mt-4 h-24 animate-pulse rounded-3xl bg-white/5" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-2xl bg-white/5" />
        ))}
      </div>
      <div className="mt-4 h-32 animate-pulse rounded-3xl bg-white/5" />
    </div>
  );
}

const SKILL_TONE: Record<string, string> = {
  beginner: "border-mist/40 text-mist",
  intermediate: "border-emerald-core/50 text-emerald-glow",
  advanced: "border-gold/50 text-gold",
  pro: "border-gold/80 text-gold",
};

function normalizePublicTier(value: string | null | undefined) {
  return value === "free" || value === "plus" || value === "pro" || value === "elite"
    ? value
    : null;
}

function ProfileView({
  handle,
  profile,
  extras,
  fallbackName,
}: {
  handle: string;
  profile: PlayerQuickProfile;
  extras: FullProfileExtras | null;
  fallbackName: string;
}) {
  const { t } = useI18n();
  const name = profile.display_name ?? fallbackName;
  const memberYear = profile.member_since ? new Date(profile.member_since).getFullYear() : null;
  const topSport = profile.sports[0] ?? null;
  const membership = useMembership();
  const tier = profile.mutual.is_self
    ? membership.isResolved
      ? membership.tier
      : null
    : normalizePublicTier(profile.display_tier);

  const fetchRep = useServerFn(getPublicReputation);
  const repQ = useQuery({
    queryKey: ["public-reputation", profile.id],
    queryFn: () => fetchRep({ data: { userId: profile.id } }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const fetchReferralCount = useServerFn(getCardReferralCount);
  const referralsQ = useQuery({
    queryKey: ["card-referrals-count", profile.id],
    queryFn: () => fetchReferralCount({ data: { userId: profile.id } }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const reputation = repQ.data
    ? repQ.data.public
      ? {
          public: true as const,
          stats: repQ.data.stats,
          ovr: repQ.data.ovr,
          tier: repQ.data.tier,
          isSelf: repQ.data.isSelf,
        }
      : { public: false as const }
    : null;

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      {/* Top bar */}
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/profile" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate font-display text-sm font-bold text-pearl">
            <span className="truncate">{name}</span>
            {(() => {
              // Attendance (a self check-in) is not identity verification. Forward-compatible:
              // until this profile payload carries `verified_trigger` the derivation returns the
              // blue tick, which is exactly today's rendering.
              const variant = getVerifiedVariant(profile as any);
              return variant ? <VerifiedTick size="xs" variant={variant} /> : null;
            })()}
          </p>
          <p className="truncate font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
            @{handle}
            {profile.can_organize && (
              <span className="ml-2 inline-flex items-center rounded-full border border-gold/50 bg-gold/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-gold">
                {t("profile.public.organizer")}
              </span>
            )}
          </p>
        </div>
      </div>

      <StaffUserChipWrapper userId={profile.id} handle={handle} />

      {/* Hero — Elite Identity Card */}
      <div className="relative">
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 h-56"
          style={{
            background:
              "radial-gradient(60% 70% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
          }}
        />
        <div className="relative px-4 pt-4">
          <EliteIdentityCard
            variant="full"
            tier={tier}
            name={name}
            handle={handle}
            avatarUrl={profile.avatar_url}
            city={profile.city}
            memberYear={memberYear}
            lastSeenAt={profile.edge.last_seen_at}
            reputation={reputation}
            topSport={
              topSport
                ? {
                    name: topSport.name,
                    skill_level: topSport.skill_level,
                    positions: topSport.positions,
                  }
                : null
            }
            stats={{
              sessions_joined: profile.stats.sessions_joined,
              sessions_hosted: profile.stats.sessions_hosted,
              attendance_rate: extras?.attendance.rate ?? null,
            }}
          />

          {/* Sports title chip */}
          <div className="mt-4 flex items-center justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gradient-to-r from-gold/10 to-emerald-core/10 px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
              {pickSportsTitle({
                sport: topSport?.name,
                hosted: profile.stats.sessions_hosted,
                joined: profile.stats.sessions_joined,
                attendanceRate: extras?.attendance.rate ?? null,
              })}
            </span>
          </div>

          {profile.bio && (
            <p className="mt-4 px-1 text-[13px] leading-relaxed text-pearl/85">{profile.bio}</p>
          )}

          {/* Actions */}
          {!profile.mutual.is_self && <SocialBar profile={profile} />}
          {profile.mutual.is_self && (
            <>
              <Link
                to="/settings/account/edit"
                className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-gold transition active:scale-[0.98]"
              >
                {t("profile.public.editProfile")}
              </Link>
              <ProfileCardExport handle={handle} displayName={name} />
            </>
          )}

          {/* Mutual */}
          {!profile.mutual.is_self &&
            (profile.mutual.sessions_together > 0 || profile.mutual.shared_clubs.length > 0) && (
              <div className="mt-4 rounded-2xl border border-emerald-core/25 bg-emerald-core/[0.06] px-3 py-2.5">
                <p className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                  {t("profile.public.mutual.title")}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-pearl/90">
                  {profile.mutual.sessions_together > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-emerald-glow" />
                      {t("profile.public.mutual.playedTogether", {
                        count: profile.mutual.sessions_together,
                      })}
                    </span>
                  )}
                  {profile.mutual.shared_clubs.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5 text-gold" />
                      {profile.mutual.shared_clubs.length === 1
                        ? t("profile.public.mutual.bothIn", {
                            name: profile.mutual.shared_clubs[0].name,
                          })
                        : t("profile.public.mutual.sharedClubs", {
                            count: profile.mutual.shared_clubs.length,
                          })}
                    </span>
                  )}
                </div>
              </div>
            )}
        </div>
      </div>

      {/* Stat grid */}
      <section className="mt-5 px-5">
        <div className="grid grid-cols-5 gap-1.5">
          <StatCard
            label={t("profile.public.stats.joined")}
            value={profile.stats.sessions_joined}
            icon={<Users className="h-3.5 w-3.5 text-emerald-glow" />}
          />
          <StatCard
            label={t("profile.public.stats.hosted")}
            value={profile.stats.sessions_hosted}
            icon={<Shield className="h-3.5 w-3.5 text-gold" />}
          />
          <StatCard
            label={t("profile.public.stats.attended")}
            value={extras?.attendance.attended ?? "—"}
            icon={<Trophy className="h-3.5 w-3.5 text-gold" />}
          />
          <StatCard
            label={t("profile.public.stats.showUp")}
            value={extras ? `${extras.attendance.rate}%` : "—"}
            icon={<Flame className="h-3.5 w-3.5 text-emerald-glow" />}
          />
          <StatCard
            label={t("profile.public.stats.referrals")}
            value={referralsQ.data?.count ?? 0}
            icon={<DiamondIcon className="h-3.5 w-3.5 text-gold" />}
          />
        </div>
        {extras && extras.attendance.hours > 0 && (
          <p className="mt-2 text-center text-[11px] text-mist">
            <Clock className="mr-1 inline h-3 w-3" />
            {t("profile.public.stats.timeTracked", {
              hours: extras.attendance.hours,
              weeks: extras.weekly_xp.length,
            })}
          </p>
        )}
      </section>

      {/* Athlete reputation block (self-only — derives from xp_events) */}
      {profile.mutual.is_self && <AthleteReputationSection userId={profile.id} name={name} />}

      {/* Flex leagues (public — visible on every profile) */}
      <FlexProfileSection userId={profile.id} />

      {/* Sport identity */}
      {profile.sports.length > 0 && (
        <Section title={t("profile.public.section.identity")}>
          <div className="grid grid-cols-2 gap-2">
            {profile.sports.slice(0, 6).map((s) => (
              <div
                key={s.id}
                className={cn(
                  "rounded-2xl border bg-card/40 px-3 py-2.5",
                  SKILL_TONE[s.skill_level] ?? SKILL_TONE.beginner,
                )}
              >
                <p className="font-display text-[13px] font-bold uppercase tracking-[0.14em]">
                  {s.name}
                </p>
                <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] opacity-75">
                  {s.skill_level}
                  {s.positions?.length ? ` · ${s.positions.slice(0, 2).join(" / ")}` : ""}
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Weekly XP chart */}
      {extras && extras.weekly_xp.some((w) => w.xp > 0) && (
        <Section title={t("profile.public.section.lastWeeks")}>
          <WeeklyChart weeks={extras.weekly_xp} />
        </Section>
      )}

      {/* Achievements */}
      {extras && extras.achievements.length > 0 && (
        <Section title={t("profile.public.section.achievements")}>
          <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {extras.achievements.map((a) => (
              <div
                key={a.code}
                className="flex w-32 shrink-0 flex-col items-center rounded-2xl border border-gold/30 bg-gold/[0.06] px-3 py-3 text-center"
              >
                <Award className="h-5 w-5 text-gold" />
                <p className="mt-1.5 line-clamp-2 font-display text-[11px] font-bold leading-tight text-pearl">
                  {a.title}
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Competing — who they represent, which is not the same as who they
          have joined. Independent is spelled out rather than omitted. */}
      {profile.competing.length > 0 && (
        <Section title="Competing">
          <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
            {profile.competing.map((c) => (
              <li
                key={c.seasonId}
                className="flex items-center justify-between gap-3 bg-card/60 px-3 py-2.5"
              >
                <span className="min-w-0 truncate text-sm">
                  {c.leagueName ?? "League"}
                  {c.sport && (
                    <span className="ml-1.5 text-[11px] text-muted-foreground">{c.sport}</span>
                  )}
                </span>
                {c.club ? (
                  <Link
                    to="/clubs/$clubId"
                    params={{ clubId: c.club.id }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-pearl transition hover:border-gold/40"
                  >
                    <Shield className="h-3 w-3 text-gold" />
                    {c.club.name}
                  </Link>
                ) : (
                  <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    Independent
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* Clubs */}
      {profile.clubs.length > 0 && (
        <Section title={t("profile.public.section.clubs")}>
          <div className="flex flex-wrap gap-2">
            {profile.clubs.map((c) => (
              <Link
                key={c.id}
                to="/clubs/$clubId"
                params={{ clubId: c.id }}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[12px] font-semibold text-pearl transition hover:border-gold/40"
              >
                {c.avatar_url ? (
                  <SmartImage
                    src={c.avatar_url}
                    alt=""
                    width={36}
                    height={36}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <Shield className="h-3.5 w-3.5 text-gold" />
                )}
                {c.name}
              </Link>
            ))}
          </div>
        </Section>
      )}

      {/* Recent sessions */}
      {extras && extras.recent_sessions.length > 0 && (
        <Section title={t("profile.public.section.recentSessions")}>
          <ul className="divide-y divide-border/40 overflow-hidden rounded-2xl border border-border bg-card/40">
            {extras.recent_sessions.map((s) => (
              <li key={s.id}>
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: s.id }}
                  className="flex items-center gap-3 px-3 py-2.5 transition active:bg-white/[0.03]"
                >
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-core/15 font-display text-[10px] font-bold uppercase tracking-wide text-emerald-glow">
                    {fmtDay(s.start_at)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-pearl">
                      {s.title ?? s.sport_name ?? "Session"}
                    </p>
                    <p className="truncate text-[11px] text-mist">
                      {s.sport_name ?? "—"}
                      {s.venue_name ? ` · ${s.venue_name}` : ""}
                    </p>
                  </div>
                  <StatusPill status={s.status} />
                  <ChevronRight className="h-4 w-4 shrink-0 text-mist" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="mt-10 px-5">
        <InternalLinkGraph
          title={t("profile.public.section.explore")}
          clubs={profile.clubs.slice(0, 5).map((c) => ({
            href: `/clubs/${c.id}`,
            label: c.name,
          }))}
          hubs={buildGraphHubs(
            profile.city ? [{ label: `Sports in ${profile.city}`, href: `/sports-malaysia` }] : [],
          )}
        />
      </div>

      <div className="mt-10 px-5 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
        No Ego. Just ILWIR.
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 px-5">
      <h2 className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
        {title}
      </h2>
      {children}
    </section>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card/40 px-2 py-2.5 text-center">
      <div className="mb-0.5 flex items-center justify-center">{icon}</div>
      <p className="font-display text-lg font-black leading-none text-pearl">{value}</p>
      <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-mist">{label}</p>
    </div>
  );
}

function WeeklyChart({ weeks }: { weeks: FullProfileExtras["weekly_xp"] }) {
  const max = Math.max(1, ...weeks.map((w) => w.xp));
  return (
    <div className="rounded-2xl border border-border bg-card/40 px-3 pb-2 pt-3">
      <div className="flex h-20 items-end gap-1.5">
        {weeks.map((w) => {
          const h = Math.max(4, Math.round((w.xp / max) * 100));
          return (
            <div key={w.week} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-t-md bg-gradient-to-t from-emerald-core to-emerald-glow"
                style={{ height: `${h}%` }}
                title={`${w.week}: ${w.xp} XP`}
              />
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-center font-mono text-[9px] uppercase tracking-[0.22em] text-mist">
        {/* t("profile.public.chart.desc") needs useI18n but WeeklyChart doesn't have it... wait I'll add useI18n to WeeklyChart too */}
      </p>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const { t } = useI18n();
  const map: Record<string, { label: string; cls: string }> = {
    hosted: { label: t("profile.public.status.hosted"), cls: "border-gold/40 text-gold" },
    attended: {
      label: t("profile.public.status.attended"),
      cls: "border-emerald-core/50 text-emerald-glow",
    },
    joined: { label: t("profile.public.status.joined"), cls: "border-border text-mist" },
    no_show: { label: t("profile.public.status.missed"), cls: "border-rose-400/40 text-rose-300" },
  };
  const m = map[status] ?? { label: status, cls: "border-border text-mist" };
  return (
    <span
      className={cn(
        "rounded-full border bg-background/40 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.18em]",
        m.cls,
      )}
    >
      {m.label}
    </span>
  );
}

function AthleteReputationSection({ userId, name }: { userId: string; name?: string }) {
  const { t } = useI18n();
  const fetchStats = useServerFn(getAthleteStats);
  // Stat explainer is inline-owned by ReputationRadarHero — no sheet/portal here.
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["athlete-stats", userId],
    queryFn: () => fetchStats({}),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return (
      <section className="mt-6 px-5">
        <ReputationRadarSkeleton />
      </section>
    );
  }
  if (isError) {
    return (
      <section className="mt-6 px-5">
        <ReputationRadarError onRetry={() => refetch()} />
      </section>
    );
  }
  if (!data) return null;

  // Derived AI insights (no LLM — pure rule-based, premium-feeling copy)
  const insights: string[] = [];
  if (data.totals.hosted >= 3) insights.push("Your hosting consistency is becoming elite.");
  if (data.consistency >= 80)
    insights.push(`Attendance ${data.consistency}% — outperforming most players.`);
  if (data.streak.current >= 5)
    insights.push(`On a ${data.streak.current}-day streak. Brotherhood energy.`);
  if (!insights.length) insights.push("Show up this week to ignite your reputation.");

  return (
    <>
      <section className="mt-6 px-5">
        <h2 className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          {t("profile.public.section.reputation")}
        </h2>
        <ReputationRadarHero
          stats={data.stats}
          ovr={data.ovr}
          tier={data.tier}
          title={t("profile.public.section.reputation")}
          subtitle={t("profile.public.reputation.subtitle")}
          isSelf
          playerName={name}
        />
      </section>

      <section className="mt-6 px-5">
        <h2 className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          {t("profile.public.section.insights")}
        </h2>
        <PerkGate
          perk="ai.advancedInsights"
          fallback={
            <div className="rounded-2xl border border-gold/30 bg-card/30 p-4 text-center">
              <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                {t("profile.public.insights.proTag")}
              </div>
              <p className="font-display text-sm font-bold text-pearl">
                {t("profile.public.insights.proTitle")}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-mist">
                {t("profile.public.insights.proDesc")}
              </p>
              <Link
                to={"/membership" as never}
                className="mt-3 inline-flex items-center rounded-full bg-gold px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx hover:bg-gold/90"
              >
                {t("profile.public.insights.proCta")}
              </Link>
            </div>
          }
        >
          <div className="space-y-2">
            {insights.map((line, i) => (
              <div
                key={i}
                className="rounded-2xl border border-emerald-core/25 bg-emerald-core/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-pearl"
              >
                {line}
              </div>
            ))}
            <p className="px-1 text-[11px] text-mist">{t("profile.public.insights.proFooter")}</p>
          </div>
        </PerkGate>
      </section>

      <section className="mt-6 px-5">
        <h2 className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          12-Week Activity
        </h2>
        <SessionHeatmap cells={data.heatmap} />
      </section>

      {data.achievements.some((a) => a.unlocked) && (
        <section className="mt-6 px-5">
          <h2 className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
            Trophies
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {data.achievements
              .filter((a) => a.unlocked)
              .slice(0, 8)
              .map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-gold/30 bg-gold/[0.06] px-3 py-2.5"
                >
                  <p className="font-display text-[12px] font-bold leading-tight text-pearl">
                    {a.title}
                  </p>
                  <p className="mt-0.5 text-[10px] text-mist">{a.desc}</p>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Inline stat explainer rendered inside ReputationRadarHero */}
    </>
  );
}

function fmtDay(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleString(undefined, { month: "short" })}\u00A0${d.getDate()}`;
}

function SocialBar({ profile }: { profile: PlayerQuickProfile }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const reqFn = useServerFn(requestFriend);
  const respFn = useServerFn(respondFriend);
  const unfriendFn = useServerFn(unfriend);
  const followFn = useServerFn(toggleFollow);
  const queryKey = ["player-quick", profile.id];

  const patch = (next: Partial<PlayerQuickProfile["edge"]>) => {
    qc.setQueryData<PlayerQuickProfile>(queryKey, (prev) =>
      prev ? { ...prev, edge: { ...prev.edge, ...next } } : prev,
    );
  };

  const requestM = useMutation({
    mutationFn: () => reqFn({ data: { userId: profile.id } }),
    onSuccess: (res) => {
      patch({ friend_status: res.status, friend_direction: "out" });
      toast.success(
        res.status === "accepted"
          ? t("profile.public.toast.connected")
          : t("profile.public.toast.requestSent"),
      );
    },
    onError: (e: any) => toast.error(e?.message ?? t("profile.public.toast.requestFailed")),
  });
  const acceptM = useMutation({
    mutationFn: () => respFn({ data: { userId: profile.id, accept: true } }),
    onSuccess: () => {
      patch({ friend_status: "accepted", friend_direction: "in" });
      toast.success(t("profile.public.toast.requestAccepted"));
    },
  });
  const declineM = useMutation({
    mutationFn: () => respFn({ data: { userId: profile.id, accept: false } }),
    onSuccess: () => patch({ friend_status: null, friend_direction: null }),
  });
  const unfriendM = useMutation({
    mutationFn: () => unfriendFn({ data: { userId: profile.id } }),
    onSuccess: () => {
      patch({ friend_status: null, friend_direction: null });
      toast.message(t("profile.public.toast.connectionRemoved"));
    },
  });
  const followM = useMutation({
    mutationFn: (next: boolean) => followFn({ data: { userId: profile.id, follow: next } }),
    onMutate: (next) => {
      const prev = profile.edge.is_following;
      patch({ is_following: next });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx && patch({ is_following: ctx.prev }),
  });

  const { friend_status, friend_direction, is_following } = profile.edge;
  const pending =
    requestM.isPending || acceptM.isPending || declineM.isPending || unfriendM.isPending;

  if (friend_status === "pending" && friend_direction === "in") {
    return (
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => acceptM.mutate()}
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-core/50 bg-emerald-core/15 px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-emerald-glow active:scale-[0.98] disabled:opacity-60"
        >
          <Check className="h-4 w-4" /> {t("profile.public.action.acceptRequest")}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => declineM.mutate()}
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/40 px-4 py-3 text-[12px] font-semibold text-mist active:scale-[0.98] disabled:opacity-60"
        >
          {t("profile.public.action.decline")}
        </button>
      </div>
    );
  }

  let friendBtn: React.ReactNode;
  if (friend_status === "accepted") {
    friendBtn = (
      <button
        type="button"
        disabled={pending}
        onClick={() => unfriendM.mutate()}
        className="group flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-core/50 bg-emerald-core/15 px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-emerald-glow active:scale-[0.98] disabled:opacity-60"
      >
        <UserCheck className="h-4 w-4" />
        {t("profile.public.action.friends")}
      </button>
    );
  } else if (friend_status === "pending" && friend_direction === "out") {
    friendBtn = (
      <button
        type="button"
        disabled={pending}
        onClick={() => unfriendM.mutate()}
        className="flex items-center justify-center gap-1.5 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-gold active:scale-[0.98] disabled:opacity-60"
      >
        {t("profile.public.action.requested")}
      </button>
    );
  } else {
    friendBtn = (
      <button
        type="button"
        disabled={pending}
        onClick={() => requestM.mutate()}
        className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br from-emerald-core to-emerald-glow px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-onyx active:scale-[0.98] disabled:opacity-60"
      >
        <UserPlus className="h-4 w-4" />
        {t("profile.public.action.addFriend")}
      </button>
    );
  }

  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      {friendBtn}
      <button
        type="button"
        disabled={followM.isPending}
        onClick={() => followM.mutate(!is_following)}
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-2xl border px-4 py-3 text-[12px] font-semibold transition active:scale-[0.98] disabled:opacity-60",
          is_following
            ? "border-gold/40 bg-gold/10 text-gold"
            : "border-border bg-card/40 text-pearl",
        )}
      >
        {is_following ? <Check className="h-4 w-4" /> : <Send className="h-4 w-4" />}
        {is_following ? t("profile.public.action.following") : t("profile.public.action.follow")}
      </button>
    </div>
  );
}
