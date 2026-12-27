import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ThemeQuickToggle } from "@/components/settings/ThemeQuickToggle";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { buildSessionShareUrl } from "@/lib/routes";
import { showServerFnErrorToast } from "@/lib/serverfn-error-toast";
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Settings,
  LogIn,
  Award,
  BarChart3,
  Image as ImageIcon,
  ChevronRight,
  LogOut,
  Flame,
  Trophy,
  Users,
  Crown,
  Zap,
  Calendar,
  Target,
  Gift,
  Activity,
  Brain,
  Loader2,
  RefreshCw,
  Moon,
  Dumbbell,
  ArrowUpDown,
  Bell,
  Info,
  ShieldCheck,
  FileText,
  Lock,
  Package,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { useUserId } from "@/hooks/use-user-id";

function ProfileBellLink() {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { count, hasUnread } = useUnreadNotifications();
  const showUnread = mounted && hasUnread;
  return (
    <Link
      to="/notifications"
      aria-label={
        showUnread
          ? t("profile.accessibility.notificationsUnread", { count })
          : t("profile.accessibility.notifications")
      }
      className="relative grid h-10 w-10 place-items-center rounded-full border border-border bg-card/60 text-mist transition hover:border-emerald-glow/50 hover:text-emerald-glow"
    >
      <Bell className="h-4 w-4" />
      {showUnread && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-emerald-glow px-1 text-[10px] font-bold leading-[18px] text-onyx text-center">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
import { SponsorDock } from "@/components/sponsors/SponsorDock";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { signOutClient } from "@/lib/auth-signout";
import { resolveProfileIdentityState } from "@/lib/profile-identity-state";
import { useI18n } from "@/lib/i18n";
import { HelpLegalCard } from "@/components/profile/HelpLegalCard";
import { useApp } from "@/lib/store";
import {
  getIdentity,
  getAiIdentityPlan,
  getPlanCompletions,
  completeMission,
  updateReminderSettings,
  getXpFeedPage,
} from "@/lib/profile.functions";
import {
  MilestoneCelebration,
  MilestoneShareButton,
  NextWeekPreview,
  MembersOnlyMissionsSlot,
} from "@/components/profile/MissionsPolish";
import {
  getCommunityBuilderStats,
  getPlayerShareBreakdown,
  getShareActivityTimeline,
  getLatestReferralLink,
} from "@/lib/player-share.functions";
import { Copy, Check as CheckIcon, AlertTriangle, Share2, LifeBuoy } from "lucide-react";
import { SettingsHint } from "@/components/profile/SettingsHint";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { cn } from "@/lib/utils";
import { PlayerCard } from "@/components/profile/PlayerCard";
import { MvpHistorySection } from "@/components/profile/MvpHistorySection";
import { CompletionRing } from "@/components/profile/CompletionRing";
import { XpFlyUpLayer, type XpBurst } from "@/components/profile/XpFlyUp";
import { ReminderCompanionCard } from "@/components/profile/ReminderCompanionCard";
import { ReputationRadarHero } from "@/components/profile/ReputationRadarHero";
import { ReputationRadarSkeleton } from "@/components/profile/ReputationRadarSkeleton";
import { ReputationRadarError } from "@/components/profile/ReputationRadarError";

import { SessionHeatmap } from "@/components/profile/SessionHeatmap";
import { ProgressionChart } from "@/components/profile/ProgressionChart";
import { AchievementBadges } from "@/components/profile/AchievementBadges";
import { PillarBadgesRow } from "@/components/profile/PillarBadgesRow";
import { ProfileTopAchievements } from "@/components/profile/ProfileTopAchievements";
import { ProfileCardExport } from "@/components/identity/ProfileCardExport";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { MembershipProfileCard } from "@/components/membership/MembershipEntry";
import { useMembership } from "@/hooks/use-membership";
import { ProfileRanks } from "@/components/profile/ProfileRanks";
import { LevelUpToast } from "@/components/profile/LevelUpToast";
import { getAthleteStats } from "@/lib/athlete-stats.functions";
import { getMyStreak } from "@/lib/user-streaks.functions";
import { StreakMechanicCard } from "@/components/profile/StreakMechanicCard";
import { isServerHiccupError, serverFnRetry, serverFnRetryDelay } from "@/lib/query-client";
import { callServerFnWithRetry, useServerFnDebugSnapshot } from "@/lib/serverfn-client";
import ilwirLogo from "@/assets/ilwir-sports-logo.png";
import { BoostBanner } from "@/components/store/BoostBanner";
import { BoostDetailsCard } from "@/components/store/BoostDetailsCard";
import { CountUpStatTile } from "@/components/profile/CountUpStatTile";
import { ViewBreakdownCTA } from "@/components/profile/ViewBreakdownCTA";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { TierName } from "@/components/identity/TierName";
import { TIER_LABEL } from "@/lib/membership-perks";
import { ReferralInviteCard } from "@/components/growth/ReferralInviteCard";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const REASON_META: Record<
  string,
  { label: string; labelKey?: string; icon: any; tone: "emerald" | "gold" }
> = {
  session_joined: {
    label: "Joined a session",
    icon: Calendar,
    tone: "emerald",
  },
  session_attended: { label: "Attended bonus", icon: Check, tone: "emerald" },
  review_attendance: {
    label: "Attendance from review",
    labelKey: "xp.reason.reviewAttendance",
    icon: Check,
    tone: "emerald",
  },
  session_hosted: { label: "Hosted a session", icon: Zap, tone: "gold" },
  mvp: { label: "Match MVP", icon: Trophy, tone: "gold" },
  prayer: { label: "Prayer logged", icon: DiamondIcon, tone: "emerald" },
  streak_bonus: { label: "Streak bonus", icon: Flame, tone: "gold" },
  plan_complete: { label: "Plan item done", icon: Brain, tone: "emerald" },
  manual: { label: "Adjustment", icon: Award, tone: "emerald" },
};
const FEED_FILTERS: Array<{ key: string; label: string; reasons: string[] }> = [
  { key: "all", label: "All", reasons: [] },
  {
    key: "attendance",
    label: "Attendance",
    reasons: ["session_joined", "session_attended", "review_attendance"],
  },
  { key: "hosting", label: "Hosting", reasons: ["session_hosted"] },
  { key: "mvp", label: "MVP", reasons: ["mvp"] },
  { key: "prayer", label: "Prayer", reasons: ["prayer", "streak_bonus"] },
  { key: "plan", label: "Plan", reasons: ["plan_complete"] },
];
const planCompletionsFallback = () => ({
  weekStart: new Date().toISOString().slice(0, 10),
  items: [] as any[],
  milestone: null as any,
  fallback: true as const,
  error: "Completion state temporarily unavailable.",
});

const aiPlanFallback = () => ({
  plan: null,
  why: null,
  source: "error" as const,
  weekStart: new Date().toISOString().slice(0, 10),
  nextRefreshAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  error: "Weekly plan temporarily unavailable. Please try again shortly.",
  correlationId: "soft-fallback" as any,
  failedStep: "cache-read" as const,
  fallback: true as const,
});

function Check(props: any) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
function timeAgo(iso: string) {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  if (d < 604800) return `${Math.floor(d / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export const Route = createFileRoute("/_tabs/profile")({
  head: () => ({
    meta: [
      { title: "Identity — ILWIR" },
      {
        name: "description",
        content:
          "Your ILWIR athlete identity — barakah level, host reputation, sessions joined and hosted, badges, streaks, and community standing across the brotherhood.",
      },
      { name: "robots", content: "noindex,nofollow,noarchive" },
      { property: "og:title", content: "Identity — ILWIR" },
      {
        property: "og:description",
        content:
          "Your ILWIR athlete identity — barakah, host reputation, sessions, badges and community standing.",
      },
      { property: "og:url", content: "https://ilwirsports.app/profile" },
      { property: "og:type", content: "profile" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/profile" }],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  // RT-04: gate identity rendering on authConfirmed, never on !loading — the
  // boot/watchdog timeouts manufacture "not loading" out of "still unknown".
  const { user, authConfirmed } = useAuth();
  const barakah = useApp((s) => s.barakah);
  const reduced = useReducedMotion();
  const fn = useServerFn(getIdentity);
  const {
    tier: membershipTier,
    isResolved: membershipResolved,
    isError: membershipError,
  } = useMembership();
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["identity", user?.id],
    // Single attempt: nesting retries inside the query retry multiplied load
    // on an overloaded backend.
    queryFn: () => callServerFnWithRetry("getIdentity", () => fn(), { maxRetries: 0 }),
    enabled: !!user,
    staleTime: 30_000,
    retry: serverFnRetry,
    retryDelay: serverFnRetryDelay,
  });

  const signOutSectionRef = useRef<HTMLDivElement | null>(null);
  const signOutButtonRef = useRef<HTMLButtonElement | null>(null);
  // Header sign-out is one tap away at the top of the page. It arms on the
  // first tap ("Sign out") and signs out on the second, so a stray tap on
  // the icon never ends the session.
  const [confirmHeaderSignOut, setConfirmHeaderSignOut] = useState(false);

  useEffect(() => {
    if (!confirmHeaderSignOut) return;
    const timer = window.setTimeout(() => setConfirmHeaderSignOut(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmHeaderSignOut]);

  const signOut = async () => {
    setConfirmHeaderSignOut(false);
    await signOutClient();
    // replace: Back must not bounce through /profile into the guard again
    navigate({ to: "/login", replace: true });
  };

  const profile = data?.profile;
  const id = data?.identity;
  const stats = data?.stats;
  // SSR-safe: only derive a dynamic initial after mount to avoid hydration mismatch
  // (server has no session/profile; client resolves to user/profile name).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const initial = mounted
    ? (profile?.display_name ?? profile?.username ?? user?.email ?? "·")
        .toString()
        .trim()
        .charAt(0)
        .toUpperCase()
    : "·";

  const pct = id ? Math.min(100, Math.round((id.xpIntoLevel / id.xpForNext) * 100)) : 0;

  // Athlete stats (real-time synced)
  const statsFn = useServerFn(getAthleteStats);
  const athleteStatsQ = useQuery({
    queryKey: ["athlete-stats", user?.id],
    queryFn: () => statsFn({}),
    enabled: !!user,
    staleTime: 30_000,
    retry: serverFnRetry,
    retryDelay: serverFnRetryDelay,
  });
  const streakFn = useServerFn(getMyStreak);
  const streakQ = useQuery({
    queryKey: ["user-streak", user?.id],
    queryFn: () => streakFn({}),
    enabled: !!user,
    staleTime: 60_000,
  });
  const streakCurrent = streakQ.data?.current_days ?? 0;
  const streakLongest = streakQ.data?.longest_days ?? 0;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`athlete-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "xp_events",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({
            queryKey: ["athlete-stats", user.id],
          });
          queryClient.invalidateQueries({ queryKey: ["identity", user.id] });
          queryClient.invalidateQueries({
            queryKey: ["player-insights", user.id],
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["athlete-stats", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-stats", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-latest-link", user.id] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "sessions",
          filter: `host_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["athlete-stats", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-stats", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-latest-link", user.id] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "player_shares",
          filter: `sharer_user_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["community-builder-stats", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-breakdown", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-timeline", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-latest-link", user.id] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "share_referral_joins",
          filter: `sharer_user_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["community-builder-stats", user.id] });
          queryClient.invalidateQueries({ queryKey: ["community-builder-timeline", user.id] });
          queryClient.invalidateQueries({ queryKey: ["athlete-stats", user.id] });
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [user?.id, queryClient]);

  const fetchBuilderStats = useServerFn(getCommunityBuilderStats);
  const fetchBreakdown = useServerFn(getPlayerShareBreakdown);
  const fetchTimeline = useServerFn(getShareActivityTimeline);
  const fetchLatestLink = useServerFn(getLatestReferralLink);
  const builderQ = useQuery({
    queryKey: ["community-builder-stats", user?.id],
    queryFn: () => fetchBuilderStats(),
    enabled: !!user?.id,
    staleTime: 60_000,
  });
  const breakdownQ = useQuery({
    queryKey: ["community-builder-breakdown", user?.id],
    queryFn: () => fetchBreakdown(),
    enabled: !!user?.id,
    staleTime: 60_000,
  });
  const timelineQ = useQuery({
    queryKey: ["community-builder-timeline", user?.id],
    queryFn: () => fetchTimeline(),
    enabled: !!user?.id,
    staleTime: 30_000,
  });
  const latestLinkQ = useQuery({
    queryKey: ["community-builder-latest-link", user?.id],
    queryFn: () => fetchLatestLink(),
    enabled: !!user?.id,
    staleTime: 60_000,
  });

  // Share completions cache with AiPlanCard (same queryKey) so the Companion
  // can derive its insight chip from real weekly progress without a re-fetch.
  const fetchPlanCompletions = useServerFn(getPlanCompletions);
  const fetchPlan = useServerFn(getAiIdentityPlan);
  const planQ = useQuery({
    queryKey: ["ai-plan", user?.id],
    queryFn: () =>
      callServerFnWithRetry<any>("getAiIdentityPlan", () => fetchPlan(), {
        fallback: aiPlanFallback,
        maxRetries: 2,
      }),
    enabled: !!user,
    staleTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const completionsQ = useQuery({
    queryKey: ["plan-completions", user?.id],
    queryFn: () =>
      callServerFnWithRetry<any>("getPlanCompletions", () => fetchPlanCompletions(), {
        fallback: planCompletionsFallback,
        maxRetries: 2,
      }),
    enabled: !!user,
    staleTime: 30_000,
    retry: false,
  });
  const weeklyProgress = useMemo(() => {
    const plan = (planQ.data as any)?.plan;
    if (!plan) return null;
    const sport = (plan.sport ?? []) as Array<{ title: string }>;
    const deen = (plan.deen ?? []) as Array<{ title: string }>;
    const total = sport.length + deen.length;
    if (total === 0) return null;
    const items = (completionsQ.data as any)?.items ?? [];
    const done = items.length;
    return { done, total };
  }, [planQ.data, completionsQ.data]);

  if (!isLoading && error && !data) {
    return (
      <ProfileServerFnError error={error} isFetching={isFetching} onRetry={() => void refetch()} />
    );
  }

  // RT-04: unresolved auth renders a neutral skeleton — never a manufactured
  // identity ("Your Identity" / Rookie / LV1 / 0 XP). A confirmed signed-out
  // visitor gets a sign-in prompt instead of default stats.
  const identityState = resolveProfileIdentityState({
    authConfirmed,
    userId: user?.id,
    identityLoading: isLoading,
  });
  if (identityState === "signed-out") {
    return (
      <div
        className="pb-[calc(env(safe-area-inset-bottom)+6rem)] px-5 pt-6"
        suppressHydrationWarning
        data-testid="profile-signed-out"
      >
        <header className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl border border-gold/40 bg-onyx p-1.5">
            <img
              src={ilwirLogo}
              alt={t("tabs.profile.logoAlt")}
              width={40}
              height={40}
              loading="eager"
              decoding="async"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-gold">
              {t("tabs.profile.logoAlt")}
            </p>
            <h1 className="font-display text-base font-black uppercase tracking-[0.18em] text-pearl">
              {t("profile.identity.title")}
            </h1>
          </div>
        </header>
        <section className="mt-6 rounded-[28px] border border-emerald-core/25 bg-card/70 p-6 text-center shadow-depth-2">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-emerald-core/30 bg-emerald-core/10 text-emerald-glow">
            <LogIn className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-pearl">
            {t("profile.identity.signInTitle")}
          </h2>
          <p className="mx-auto mt-2 max-w-xs text-[13px] leading-snug text-mist">
            {t("profile.identity.signInBody")}
          </p>
          <Link
            to="/login"
            search={{ redirect: "/profile" } as never}
            data-testid="profile-signed-out-signin"
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-gradient-emerald px-6 py-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition-transform active:scale-[0.98]"
          >
            {t("profile.identity.signInCta")}
          </Link>
        </section>
      </div>
    );
  }

  if (identityState !== "ready") {
    return (
      <div
        className="pb-[calc(env(safe-area-inset-bottom)+6rem)]"
        suppressHydrationWarning
        data-testid="profile-identity-pending"
        role="status"
        aria-busy="true"
        aria-label={t("profile.identity.loading")}
      >
        <div className="px-5 pt-5">
          <div className="h-11 w-40 animate-pulse rounded-2xl bg-card/60 motion-reduce:animate-none" />
        </div>
        <section className="relative px-5 pt-4">
          <div className="relative overflow-hidden rounded-[28px] border border-border/70 bg-card/70 p-5">
            <div className="flex items-center gap-3">
              <div className="h-20 w-20 animate-pulse rounded-full bg-card/60 motion-reduce:animate-none" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-6 w-2/3 animate-pulse rounded-lg bg-card/60 motion-reduce:animate-none" />
                <div className="h-3 w-1/3 animate-pulse rounded-lg bg-card/40 motion-reduce:animate-none" />
                <div className="h-5 w-1/4 animate-pulse rounded-full bg-card/40 motion-reduce:animate-none" />
              </div>
            </div>
            <div className="mt-5 h-3 w-full animate-pulse rounded-full bg-card/40 motion-reduce:animate-none" />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="pb-[calc(env(safe-area-inset-bottom)+6rem)]" suppressHydrationWarning>
      <LevelUpToast level={id?.level ?? 1} />

      {/* ============ Brand Header (single settings, +bell, +barakah) ============ */}
      {/* Contrast pass: title stacks above the icon row so a long localized
          title can never slide under the icon buttons on narrow screens. */}
      <header className="flex flex-col gap-3 px-5 pt-5">
        <div className="flex items-center gap-3">
        <div
          className="grid h-11 w-11 place-items-center rounded-2xl border border-gold/40 bg-onyx p-1.5"
          style={{
            boxShadow:
              "0 0 0 1px oklch(0.86 0.08 84 / 0.25), 0 14px 30px -14px oklch(0.78 0.17 156 / 0.5)",
          }}
        >
          <img
            src={ilwirLogo}
            alt={t("tabs.profile.logoAlt")}
            width={40}
            height={40}
            loading="eager"
            decoding="async"
            className="h-full w-full object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-gold">
            {t("tabs.profile.logoAlt")}
          </p>
          <h1 className="font-display text-base font-black uppercase tracking-[0.18em] text-pearl">
            {t("profile.identity.title")}
          </h1>
        </div>
        </div>
        <div className="flex items-center justify-end gap-3">
        <ProfileBellLink />

        <Link
          to="/deen"
          aria-label={t("profile.accessibility.barakah")}
          className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card/60 text-mist transition hover:border-gold/50 hover:text-gold"
        >
          <Moon className="h-4 w-4" />
        </Link>
        <ThemeQuickToggle />
        <div className="relative">
          <Link
            to="/settings"
            aria-label={t("profile.accessibility.openSettings")}
            className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card/60 text-mist transition hover:border-gold/50 hover:text-gold"
          >
            <Settings className="h-4 w-4" />
          </Link>
          <SettingsHint />
        </div>
        <button
          type="button"
          data-testid="profile-header-signout"
          onClick={() => {
            if (confirmHeaderSignOut) void signOut();
            else setConfirmHeaderSignOut(true);
          }}
          aria-label={t("profile.action.signOut")}
          className={cn(
            "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border px-3 text-mist transition",
            confirmHeaderSignOut
              ? "border-rose-400 bg-rose-500/15 text-rose-200"
              : "border-border bg-card/60 hover:border-rose-400/50 hover:text-rose-300",
          )}
        >
          <LogOut className="h-4 w-4" />
          {confirmHeaderSignOut && (
            <span className="font-display text-[11px] font-semibold uppercase tracking-[0.12em]">
              {t("profile.action.signOut")}
            </span>
          )}
        </button>
        </div>
      </header>

      <div className="mt-3 flex justify-center px-5">
        <BoostBanner />
      </div>

      {/* ============ Membership entry (flag-gated) ============ */}
      <MembershipProfileCard />

      {/* ============ Identity Hero ============ */}
      <section className="relative px-5 pt-4">
        {/* ambient aura */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-6 h-56 opacity-70 blur-3xl"
          style={{
            background:
              "radial-gradient(60% 60% at 50% 30%, color-mix(in oklab, var(--emerald-glow) 22%, transparent) 0%, transparent 70%)",
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-[28px] border border-border/70 bg-card/70 p-5 backdrop-blur-md shadow-depth-2"
        >
          {/* Static prestige sheen (motion policy: no loops off /) */}
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-1 opacity-30"
            style={{
              background:
                "conic-gradient(from 120deg at 50% 50%, transparent 0deg, color-mix(in oklab, var(--gold) 35%, transparent) 60deg, transparent 120deg, color-mix(in oklab, var(--emerald-glow) 35%, transparent) 220deg, transparent 320deg)",
              maskImage: "radial-gradient(closest-side at 50% 50%, transparent 60%, black 100%)",
            }}
          />

          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {membershipResolved && membershipTier ? (
                <AvatarTier
                  userId={user?.id}
                  avatarUrl={profile?.avatar_url}
                  displayName={profile?.display_name ?? profile?.username}
                  tier={asDisplayTier(membershipTier)}
                  size={80}
                  level={id?.level}
                  verified={!!profile?.is_verified}
                  noOpen
                />
              ) : (
                <PlayerAvatar
                  userId={user?.id}
                  avatarUrl={profile?.avatar_url}
                  displayName={profile?.display_name ?? profile?.username}
                  size={80}
                  level={id?.level}
                  verified={!!profile?.is_verified}
                  noOpen
                />
              )}
              <div className="min-w-0">
                {membershipResolved && membershipTier ? (
                  <TierName
                    name={
                      mounted
                        ? (profile?.display_name ?? profile?.username ?? "Your Identity")
                        : "Your Identity"
                    }
                    tier={asDisplayTier(membershipTier)}
                    verified={!!profile?.is_verified}
                    className="font-display text-xl"
                    fallbackColor="text-pearl"
                  />
                ) : (
                  <span className="font-display text-xl font-bold text-pearl">
                    {mounted
                      ? (profile?.display_name ?? profile?.username ?? "Your Identity")
                      : "Your Identity"}
                  </span>
                )}
                <p className="truncate text-[11px] text-mist">
                  @{mounted && profile?.username ? profile.username : "ilwir"}
                  {mounted && profile?.location ? ` · ${profile.location}` : ""}
                </p>
                {mounted && user?.phone && (
                  <Link
                    to="/settings/account/edit"
                    className="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-glow/30 bg-background/40 px-2 py-0.5 font-mono text-[10px] tracking-wide text-emerald-glow/90 hover:border-emerald-glow/60"
                    aria-label={t("profile.accessibility.editPhone")}
                  >
                    <ShieldCheck className="h-3 w-3" />+{user.phone}
                  </Link>
                )}
                <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/40 px-2 py-0.5 text-[10px] uppercase tracking-[0.22em] text-emerald-glow">
                  <DiamondIcon className="h-3 w-3" />{" "}
                  {id?.tier.name ?? t("profile.identity.rookie")}
                </p>
                {mounted && builderQ.data && builderQ.data.referrals > 0 && (
                  <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.22em] text-gold">
                    <Users className="h-3 w-3" /> Builder Lv {builderQ.data.level} · +
                    {Math.floor(builderQ.data.referrals / 3) * 10} XP
                  </p>
                )}
              </div>
            </div>
            {mounted && athleteStatsQ.data?.ilwirId && (
              <span className="self-start rounded-full border border-gold/30 bg-background/50 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.22em] text-gold">
                ILW-{athleteStatsQ.data.ilwirId}
              </span>
            )}
          </div>

          <PersonalMotivation surface="profile" variant="inline" className="mt-4" />

          <BoostDetailsCard className="mt-4" />

          {/* XP & Honours rail */}
          <div className="relative mt-5" data-testid="profile-progression-rail">
            <div className="flex items-baseline justify-between">
              <p className="font-display text-[11px] uppercase tracking-[0.28em] text-mist">
                {t("profile.identity.progression")}
              </p>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span data-testid="profile-xp-total" className="text-pearl/80">
                  {id?.xp ?? 0} <span className="text-mist">XP</span>
                </span>
                <span className="text-mist/80">·</span>
                <Link
                  to={"/leagues" as never}
                  data-testid="profile-honours-total"
                  className="text-gold hover:underline"
                  title={t("tabs.profile.honoursTitle")}
                >
                  {id?.honours ?? athleteStatsQ.data?.totals?.honours ?? 0}{" "}
                  <span className="text-gold/70">{t("tabs.profile.honours")}</span>
                </Link>
              </div>
            </div>
            <div className="relative mt-2 h-3 overflow-hidden rounded-full border border-border/60 bg-background/60">
              <motion.div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow), var(--gold))",
                  boxShadow: "0 0 18px color-mix(in oklab, var(--emerald-glow) 60%, transparent)",
                }}
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
              />
              {/* XP bar shimmer — static per motion policy */}
            </div>
            {(() => {
              const honoursTotal = id?.honours ?? athleteStatsQ.data?.totals?.honours ?? 0;
              const xpTotal = id?.xp ?? 0;
              const sumRecognition = xpTotal + honoursTotal;
              if (!id) return <p className="mt-2 text-[10px] text-mist">—</p>;
              const remaining = id.xpForNext - id.xpIntoLevel;
              const nearMiss = remaining > 0 && remaining <= 80;
              return (
                <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                  {nearMiss ? (
                    <p className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/10 px-2.5 py-0.5 font-semibold text-gold">
                      <span className="font-mono tabular-nums">{remaining} XP</span>
                      <span className="text-gold/80">
                        {t("profile.identity.nearMiss", { next: id.level + 1 })}
                      </span>
                    </p>
                  ) : (
                    <p className="text-mist">
                      {t("profile.identity.xpToNext", { remaining, next: id.level + 1 })}
                    </p>
                  )}
                  <span
                    data-testid="profile-recognition-sum"
                    className="font-mono tabular-nums text-mist/80"
                    title={`${xpTotal} XP + ${honoursTotal} Honours`}
                  >
                    Total: {sumRecognition} pts
                  </span>
                </div>
              );
            })()}
          </div>

          {/* 60-day attendance ratio, current streak, and wins */}
          <div className="relative mt-5 grid grid-cols-3 gap-3">
            <Ring
              label={`${t("settings.row.attendance")} · 60d`}
              value={athleteStatsQ.data?.consistency ?? 0}
              suffix="%"
              tone="emerald"
              icon={Target}
            />
            <StreakMechanicCard
              streak={streakQ.data}
              isLoading={streakQ.isLoading}
              isError={streakQ.isError}
              onRetry={() => streakQ.refetch()}
            />
            <Ring
              label={t("profile.stats.wins")}
              value={stats?.wins ?? 0}
              tone="emerald"
              icon={Trophy}
            />
          </div>
        </motion.div>
      </section>

      {/* ============ Luxury Player Card (AI insights) ============ */}
      <PlayerCard
        name={profile?.display_name ?? profile?.username ?? "ILWIR Athlete"}
        avatarUrl={profile?.avatar_url}
        initial={initial}
        level={id?.level ?? 1}
        sport={(data as any)?.topSport ?? null}
        position={(data as any)?.position ?? null}
        energy={(data as any)?.energy ?? null}
        verified={(profile as any)?.verified ?? false}
        streak={{ currentDays: streakCurrent, longestDays: streakLongest }}
      />

      {user && profile ? (
        <ReferralInviteCard
          userId={user.id}
          displayName={profile.display_name ?? profile.username ?? "ILWIR Athlete"}
        />
      ) : null}

      {/* ============ Athlete Stats System ============ */}
      {athleteStatsQ.data ? (
        <section className="mx-5 mt-5 space-y-4">
          <ReputationRadarHero
            stats={athleteStatsQ.data.stats}
            ovr={athleteStatsQ.data.ovr}
            tier={athleteStatsQ.data.tier}
            title={t("profile.reputation.title")}
            subtitle={t("profile.reputation.subtitle")}
            isSelf
            playerName={profile?.display_name ?? profile?.username ?? "ILWIR Athlete"}
          />
          <AchievementBadges items={athleteStatsQ.data.achievements} />
          <PillarBadgesRow />
          {user && profile ? (
            <ProfileCardExport
              userId={user.id}
              handle={profile.username ?? ""}
              displayName={profile.display_name ?? profile.username ?? "ILWIR Athlete"}
            />
          ) : null}
        </section>
      ) : athleteStatsQ.isLoading || athleteStatsQ.isFetching ? (
        <section className="mx-5 mt-5 space-y-4">
          <ReputationRadarSkeleton />
        </section>
      ) : athleteStatsQ.isError ? (
        <section className="mx-5 mt-5 space-y-4">
          <ReputationRadarError onRetry={() => athleteStatsQ.refetch()} />
        </section>
      ) : null}

      <ProfileTopAchievements />

      <ProfileRanks />

      {athleteStatsQ.data && (
        <section className="mx-5 mt-2 space-y-4">
          <SessionHeatmap cells={athleteStatsQ.data.heatmap} />
          <ProgressionChart data={athleteStatsQ.data.progression} />
        </section>
      )}

      <section
        aria-label={t("profile.accessibility.playerStats")}
        data-testid="profile-stat-tiles"
        className="mx-5 mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5"
      >
        {[
          {
            l: t("profile.stats.sessions"),
            v: stats?.sessions ?? 0,
            accent: "emerald" as const,
            Icon: Calendar,
          },
          {
            l: t("profile.stats.hosted"),
            v: stats?.hostedValidated ?? stats?.hosted ?? 0,
            accent: "gold" as const,
            Icon: Zap,
          },
          {
            l: t("profile.stats.mvps"),
            v: stats?.mvps ?? 0,
            accent: "gold" as const,
            Icon: Trophy,
          },
          {
            l: t("profile.stats.salah"),
            v: stats?.prayerDays30 ?? 0,
            accent: "emerald" as const,
            Icon: DiamondIcon,
          },
          {
            l: "Honours",
            v: stats?.honours ?? athleteStatsQ.data?.totals?.honours ?? 0,
            accent: "gold" as const,
            Icon: Award,
            href: "/leagues",
          },
        ].map(({ l, v, accent, Icon, href }) => {
          const tile = (
            <CountUpStatTile
              key={l}
              label={l}
              value={!mounted || isLoading ? 0 : v}
              accent={accent}
              icon={<Icon className="h-3.5 w-3.5" />}
            />
          );
          if (href) {
            return (
              <Link
                key={l}
                to={href as never}
                className="block transition hover:opacity-90"
                title={t("tabs.profile.competitionsTitle")}
              >
                {tile}
              </Link>
            );
          }
          return tile;
        })}
      </section>

      <section className="mx-5 mt-3" data-testid="profile-view-breakdown">
        <ViewBreakdownCTA
          label={t("profile.reputation.viewBreakdown")}
          hint={t("profile.reputation.viewBreakdownHint")}
          onClick={() => {
            if (typeof document !== "undefined") {
              const button = document.getElementById(
                "reputation-ovr-toggle",
              ) as HTMLButtonElement | null;
              button?.scrollIntoView({ behavior: "smooth", block: "center" });
              window.setTimeout(() => {
                button?.focus({ preventScroll: true });
                if (button?.getAttribute("aria-expanded") !== "true") button?.click();
              }, 420);
            }
          }}
        />
      </section>

      {/* ============ Community Builder ============ */}
      <CommunityBuilderSection
        builderQ={builderQ}
        breakdownQ={breakdownQ}
        timelineQ={timelineQ}
        latestLinkQ={latestLinkQ}
      />

      {/* ============ MVP History ============ */}
      <MvpHistorySection userId={user?.id ?? null} />

      {/* Achievements live in a single unified <AchievementBadges> grid above. */}

      {/* ============ Clubs ============ */}
      {(data?.clubs?.length ?? 0) > 0 && (
        <>
          <h2 className="mt-4 px-5 font-display text-lg font-bold text-pearl">
            {t("profile.clubs.title")}
          </h2>
          <div className="mt-2 flex gap-3 overflow-x-auto px-5 pb-2">
            {(data?.clubs ?? []).map((c: any) => (
              <Link
                to="/clubs/$clubId"
                params={{ clubId: c.club_id }}
                key={c.club_id}
                className="flex w-32 shrink-0 flex-col items-center gap-2 rounded-2xl border border-border bg-card/60 p-3 backdrop-blur-xl"
              >
                <div className="grid h-12 w-12 place-items-center overflow-hidden rounded-xl bg-gradient-emerald">
                  {c.clubs?.logo_url ? (
                    <img
                      src={c.clubs.logo_url}
                      alt=""
                      width={40}
                      height={40}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Users className="h-5 w-5 text-onyx" />
                  )}
                </div>
                <p className="line-clamp-1 text-center text-[11px] font-semibold text-pearl">
                  {c.clubs?.name ?? t("profile.clubs.fallback")}
                </p>
                <p className="text-[9px] uppercase tracking-[0.22em] text-mist">{c.role}</p>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* ============ Weekly Momentum lives in the Deen tab under Barakah — intentionally not rendered here ============ */}

      {/* ============ XP Activity Feed ============ */}
      <XpActivityFeed />

      {/* ============ ILWIR Companion (reminders) ============ */}
      <ReminderCompanionCard profile={profile ?? null} weeklyProgress={weeklyProgress} />

      {/* ============ Legal acceptance ============ */}
      <LegalAcceptanceCard profile={profile ?? null} />

      {/* ============ Help & Legal (no drawer exists: this is the in-app entry to the policy pages) ============ */}
      <HelpLegalCard />

      {/* ============ Quick links ============ */}
      <section
        id="rewards-section"
        className="mx-5 mt-6 divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-elegant scroll-mt-24"
      >
        <button
          type="button"
          onClick={() => void signOut()}
          data-testid="profile-quick-signout"
          className="flex w-full items-center gap-3 px-4 py-4 text-left"
        >
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500/10">
            <LogOut className="h-4 w-4 text-rose-300" />
          </div>
          <div className="flex-1">
            <p className="font-display text-sm font-semibold text-pearl">
              {t("profile.action.signOut")}
            </p>
            <p className="truncate text-[11px] text-mist">
              {t("settings.signedInAs")} {user?.email ?? ""}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-mist" />
        </button>
        {[
          // Spec 016 FR-016-40: Settings is the first thing people look for.
          {
            icon: Settings,
            label: t("profile.links.settings"),
            value: t("profile.links.settingsValue"),
            to: "/settings" as const,
          },
          {
            icon: Package,
            label: "My orders",
            value: "Track your ILWIR kit orders",
            to: "/orders" as const,
          },
          {
            icon: Gift,
            label: t("profile.links.rewards"),
            value: id ? t("profile.links.rewardsValue", { level: id.level }) : "—",
            to: "/rewards" as const,
          },
          {
            icon: BarChart3,
            label: t("profile.links.history"),
            value: t("profile.links.historyValue", { count: stats?.sessions ?? 0 }),
            to: "/sessions/mine" as const,
          },
          {
            icon: ImageIcon,
            label: t("profile.links.gallery"),
            value: t("profile.links.galleryValue"),
            to: "/gallery" as const,
          },
          {
            icon: Award,
            label: t("profile.links.membership"),
            value: membershipError
              ? t("membership.statusUnavailable")
              : !membershipResolved || !membershipTier
                ? t("membership.statusChecking")
                : membershipTier === "free"
                  ? t("profile.links.membershipLocked")
                  : `${TIER_LABEL[membershipTier]} · ${t("profile.links.membershipActive")}`,
            // Was `to: null` — a chevron row that did nothing when tapped.
            to: "/membership" as const,
          },
          {
            icon: LifeBuoy,
            label: t("profile.links.help"),
            value: t("profile.links.helpValue"),
            to: "/settings/support" as const,
          },
        ].map((row) => {
          const inner = (
            <>
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/15">
                <row.icon className="h-4 w-4 text-emerald-glow" />
              </div>
              <div className="flex-1">
                <p className="font-display text-sm font-semibold text-pearl">{row.label}</p>
                <p className="text-[11px] text-mist">{row.value}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-mist" />
            </>
          );
          // Every row links somewhere (Spec 016 removed the inert button).
          return (
            <Link
              key={row.label}
              to={row.to}
              className="flex w-full items-center gap-3 px-4 py-4 text-left"
            >
              {inner}
            </Link>
          );
        })}
      </section>

      <div ref={signOutSectionRef} className="mx-5 mt-4 scroll-mt-24">
        <button
          ref={signOutButtonRef}
          onClick={() => void signOut()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 py-3.5 font-display text-sm font-semibold uppercase tracking-[0.2em] text-mist transition hover:text-pearl"
        >
          <LogOut className="h-4 w-4" /> {t("profile.action.signOut")}
        </button>
      </div>

      <SponsorDock variant="minimal" />
      <ProfileServerFnDebugPanel />
    </div>
  );
}

function ProfileServerFnError({
  error,
  isFetching,
  onRetry,
}: {
  error: unknown;
  isFetching: boolean;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const title = isServerHiccupError(error)
    ? t("tabs.profile.serverHiccup")
    : t("tabs.profile.profileUnavailable");
  return (
    <>
      <div className="flex min-h-[70vh] items-center justify-center px-5 pb-[calc(env(safe-area-inset-bottom)+6rem)]">
        <section className="w-full max-w-md rounded-3xl border border-border bg-card p-5 text-center shadow-elegant">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-emerald-core/30 bg-emerald-core/10 text-emerald-glow">
            <RefreshCw className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-display text-xl font-bold text-pearl">{title}</h1>
          <p className="mt-2 text-sm text-mist">
            {t("tabs.profile.reconnectFailed")}
          </p>
          <button
            onClick={onRetry}
            disabled={isFetching}
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-2xl border border-emerald-core/40 bg-emerald-core px-4 py-3 font-display text-sm font-semibold uppercase tracking-[0.18em] text-onyx disabled:opacity-60"
          >
            <RefreshCw className="h-4 w-4" />
            {isFetching ? "Retrying" : "Retry"}
          </button>
        </section>
      </div>
      <ProfileServerFnDebugPanel />
    </>
  );
}

function ProfileServerFnDebugPanel() {
  const { t } = useI18n();
  const snapshot = useServerFnDebugSnapshot();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      setEnabled(
        import.meta.env.DEV ||
          params.has("debugServerFn") ||
          localStorage.getItem("ilwir.serverFnDebug") === "1",
      );
    } catch {
      setEnabled(false);
    }
  }, []);

  if (!enabled || !snapshot) return null;
  const tone =
    snapshot.status === "success"
      ? "border-emerald-core/40 text-emerald-glow"
      : snapshot.status === "error" || snapshot.status === "soft-fallback"
        ? "border-gold/50 text-gold"
        : "border-border text-mist";

  return (
    <aside className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-3 z-40 w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-card/95 p-3 shadow-depth-2 backdrop-blur-md">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="min-w-0">
          <span className="block font-display text-[12px] font-bold uppercase tracking-[0.18em] text-pearl">
            {t("tabs.profile.serverFnDebug")}
          </span>
          <span className="block truncate font-mono text-[10px] text-mist">
            {snapshot.endpoint} · {snapshot.status}
          </span>
        </span>
        <span className={cn("rounded-full border px-2 py-0.5 font-mono text-[10px]", tone)}>
          {snapshot.httpStatus ?? "OK"}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-2 border-t border-border pt-3 text-[11px] text-mist">
          <div className="grid grid-cols-2 gap-2 font-mono">
            <p>
              Attempt {snapshot.attempt}/{snapshot.maxAttempts}
            </p>
            <p>500s/session {snapshot.countThisSession}</p>
            <p className="col-span-2">{snapshot.at}</p>
            {snapshot.nextRetryInMs ? (
              <p className="col-span-2">Retry in {snapshot.nextRetryInMs}ms</p>
            ) : null}
          </div>
          {snapshot.exception && (
            <pre className="max-h-24 overflow-auto rounded-xl border border-gold/30 bg-background/70 p-2 text-gold">
              {snapshot.exception}
            </pre>
          )}
          <pre className="max-h-44 overflow-auto rounded-xl border border-border bg-background/70 p-2 text-mist">
            {JSON.stringify(snapshot.responsePayload, null, 2) ?? "null"}
          </pre>
        </div>
      )}
    </aside>
  );
}

function AiPlanCardFallback({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <section className="mx-5 mt-6">
      <div className="rounded-2xl border border-emerald-core/25 bg-card/60 p-5 text-center backdrop-blur-md">
        <p className="font-display text-base font-bold text-pearl">{t("tabs.profile.weeklyPlanUnavailable")}</p>
        <p className="mx-auto mt-1.5 max-w-xs text-[12px] leading-snug text-mist">
          {t("tabs.profile.weeklyPlanFallbackBody")}
        </p>
        <button
          onClick={reset}
          className="mt-3 inline-flex items-center justify-center rounded-full border border-emerald-glow/40 bg-emerald-core/15 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/25"
        >
          {t("tabs.profile.tryAgain")}
        </button>
      </div>
    </section>
  );
}

export function AiPlanCard(props: { whyDeen: string | null; profile: any }) {
  return (
    <ReportingErrorBoundary
      source="AiPlanCard"
      fallback={({ error, reset }) => <AiPlanCardFallback error={error} reset={reset} />}
    >
      <AiPlanCardInner {...props} />
    </ReportingErrorBoundary>
  );
}

function AiPlanCardInner({ whyDeen, profile }: { whyDeen: string | null; profile: any }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const qc = useQueryClient();
  const fn = useServerFn(getAiIdentityPlan);
  const completionsFn = useServerFn(getPlanCompletions);
  const completeFn = useServerFn(completeMission);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ["ai-plan", user?.id],
    queryFn: () =>
      callServerFnWithRetry<any>("getAiIdentityPlan", () => fn(), {
        fallback: aiPlanFallback,
        maxRetries: 2,
      }),
    enabled: !!user,
    staleTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    retry: false,
  });

  // Surface a toast once per distinct failure so the profile page never sits
  // on a silent empty state. The user can still click Retry below.
  const lastErrorToastRef = useRef<string | null>(null);
  useEffect(() => {
    const src = (data as any)?.source;
    const err = (data as any)?.error;
    const cid = (data as any)?.correlationId;
    const step = (data as any)?.failedStep;
    if (src === "error" && err && lastErrorToastRef.current !== err) {
      lastErrorToastRef.current = err;
      showServerFnErrorToast({
        title: "Weekly plan unavailable",
        error: err,
        correlationId: cid,
        failedStep: step,
        onRetry: () => refetch(),
      });
    }
    if (src !== "error") lastErrorToastRef.current = null;
  }, [data, refetch]);
  const { data: completions } = useQuery({
    queryKey: ["plan-completions", user?.id],
    queryFn: () =>
      callServerFnWithRetry<any>("getPlanCompletions", () => completionsFn(), {
        fallback: planCompletionsFallback,
        maxRetries: 2,
      }),
    enabled: !!user,
    staleTime: 30_000,
    retry: false,
  });
  const doneSet = useMemo(() => {
    const s = new Set<string>();
    (completions?.items ?? []).forEach((it: any) => s.add(`${it.category}:${it.title}`));
    return s;
  }, [completions]);

  // XP fly-up bursts (auto-pruned after animation).
  const [bursts, setBursts] = useState<XpBurst[]>([]);
  const burstSeq = useRef(0);
  const triggerBurst = (x: number, y: number, xp: number, tone: "emerald" | "gold") => {
    const id = ++burstSeq.current;
    setBursts((b) => [...b, { id, xp, tone, x, y }]);
    window.setTimeout(() => setBursts((b) => b.filter((it) => it.id !== id)), 1200);
  };

  // Immediate per-key lock so rapid double-clicks can't queue multiple
  // mutations while the optimistic cache update is still propagating.
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());
  const keyOf = (c: "sport" | "deen", t: string) => `${c}:${t}`;

  // Milestone-unlock UX: animate the banner + toast ONLY on the actual
  // unlock event for this week. Back-nav / refresh should not re-trigger.
  const milestoneStorageKey = (ws: string) => `ilwir.milestone.seen.${ws}`;
  const [milestoneJustUnlocked, setMilestoneJustUnlocked] = useState(false);

  const mutate = useMutation({
    mutationFn: (vars: { category: "sport" | "deen"; title: string; xp: number }) =>
      callServerFnWithRetry<any>("completeMission", () => completeFn({ data: vars }), {
        fallback: (_error: unknown, lastPayload: unknown) => ({
          ok: false,
          alreadyDone: false,
          xpAwarded: 0,
          milestoneUnlocked: false,
          error: (lastPayload as any)?.message ?? "Mission save temporarily unavailable.",
          fallback: true as const,
        }),
        maxRetries: 2,
      }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ["plan-completions", user?.id] });
      const prev = qc.getQueryData<any>(["plan-completions", user?.id]);
      const items = [
        ...(prev?.items ?? []),
        {
          category: vars.category,
          title: vars.title,
          completed_at: new Date().toISOString(),
        },
      ];
      qc.setQueryData(["plan-completions", user?.id], {
        ...(prev ?? { weekStart: "" }),
        items,
      });
      return { prev };
    },
    onError: (e: any, vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["plan-completions", user?.id], ctx.prev);
      setPendingKeys((s) => {
        const n = new Set(s);
        n.delete(keyOf(vars.category, vars.title));
        return n;
      });
      showServerFnErrorToast({
        title: "Could not save",
        error: e?.message ?? e?.error,
        correlationId: e?.correlationId,
        failedStep: e?.failedStep,
      });
    },
    onSuccess: (res: any, vars) => {
      if (res && res.ok === false) {
        // Server completed the insert but XP award failed (e.g. enum / RLS).
        showServerFnErrorToast({
          title: "XP could not be awarded",
          error: res.error,
          correlationId: res.correlationId,
          failedStep: res.failedStep,
        });
        setPendingKeys((s) => {
          const n = new Set(s);
          n.delete(keyOf(vars.category, vars.title));
          return n;
        });
        qc.invalidateQueries({ queryKey: ["plan-completions", user?.id] });
        return;
      }
      if (res?.milestoneUnlocked) {
        const ws = (completions as any)?.weekStart ?? "";
        try {
          if (ws && typeof window !== "undefined") {
            window.localStorage.setItem(milestoneStorageKey(ws), "1");
          }
        } catch {
          /* storage unavailable */
        }
        setMilestoneJustUnlocked(true);
        toast.success("Weekly Milestone unlocked", {
          description: `All six missions complete. +${res.xpAwarded} XP. MashaAllah.`,
          duration: 5000,
        });
      } else if (res?.xpAwarded > 0) {
        toast.success(`Logged with intention. +${res.xpAwarded} XP.`);
      }
      setPendingKeys((s) => {
        const n = new Set(s);
        n.delete(keyOf(vars.category, vars.title));
        return n;
      });
      qc.invalidateQueries({ queryKey: ["identity", user?.id] });
      qc.invalidateQueries({ queryKey: ["plan-completions", user?.id] });
    },
  });

  const plan = data?.plan as any;
  const sport = (plan?.sport ?? []) as Array<{
    title: string;
    detail: string;
    xp?: number;
    pillar?: string;
  }>;
  const deen = (plan?.deen ?? []) as Array<{
    title: string;
    detail: string;
    xp?: number;
    pillar?: string;
  }>;
  const totalItems = sport.length + deen.length;
  const doneItems =
    sport.filter((it) => doneSet.has(`sport:${it.title}`)).length +
    deen.filter((it) => doneSet.has(`deen:${it.title}`)).length;
  const progressPct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;
  const planLocked = !!data?.plan; // already exists this week → refresh disabled
  const capped = data?.source === "capped";
  const milestoneUnlocked = !!completions?.milestone || (totalItems > 0 && doneItems >= totalItems);

  // If the milestone was already unlocked in a prior session (e.g. user
  // navigates back to /profile later in the week), suppress the entry
  // animation by reading the per-week "seen" flag.
  const milestoneSeen = useMemo(() => {
    const ws = (completions as any)?.weekStart;
    if (!ws || typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(milestoneStorageKey(ws)) === "1";
    } catch {
      return false;
    }
  }, [(completions as any)?.weekStart]);

  const encouragement = useMemo(() => {
    if (totalItems === 0) return null;
    if (milestoneUnlocked) return "Full week complete. Carry this discipline forward.";
    if (doneItems === 0) return "A new week, a new chance. Begin with one small action.";
    if (doneItems >= totalItems - 1) return "One mission away from the weekly milestone.";
    if (doneItems >= Math.ceil(totalItems / 2))
      return "Halfway through. Steady, intentional, consistent.";
    return "Momentum is building. No rush, just presence.";
  }, [doneItems, totalItems, milestoneUnlocked]);

  // Live "Next AI Surge unlocks in Xd Yh" countdown — days+hours, ticks
  // every minute. Always renders the label; the button is disabled while
  // `planLocked` is true, so users see exactly when the next plan opens.
  // Start at 0 to keep SSR and first client render aligned; the ticker then
  // populates real time post-mount so the countdown UI doesn't trigger a
  // hydration mismatch on the disabled/className branch.
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const refreshCountdown = useMemo(() => {
    const next = (data as any)?.nextRefreshAt as string | undefined;
    if (!next || !now) return null;
    const t = Date.parse(next);
    if (Number.isNaN(t)) return null;
    const diff = t - now;
    if (diff <= 0) return null;
    const totalMins = Math.floor(diff / 60_000);
    const days = Math.floor(totalMins / 1440);
    const hrs = Math.floor((totalMins % 1440) / 60);
    if (days > 0) return `${days}d ${hrs}h`;
    const mins = totalMins % 60;
    return hrs >= 1 ? `${hrs}h ${mins}m` : `${mins}m`;
  }, [data, now]);

  const onMissionClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    category: "sport" | "deen",
    title: string,
    xp: number,
    currentlyDone: boolean,
  ) => {
    if (currentlyDone) return; // locked — no-op
    const k = keyOf(category, title);
    if (pendingKeys.has(k)) return; // already in flight — guard against rapid double-tap
    setPendingKeys((s) => {
      const n = new Set(s);
      n.add(k);
      return n;
    });
    const rect = e.currentTarget.getBoundingClientRect();
    triggerBurst(rect.right - 24, rect.top + 18, xp, category === "deen" ? "gold" : "emerald");
    mutate.mutate({ category, title, xp });
  };

  // Signed-out / soft-auth fallback — render an empty plan preview instead
  // of a blank card. Triggered when getAiIdentityPlan returns the
  // AUTH_REQUIRED fallback payload (no bearer / expired session).
  const planSource = (data as any)?.source;
  const planErrorCode = (data as any)?.errorCode;
  const isSignedOutFallback =
    planSource === "signed-out" || planErrorCode === "AUTH_REQUIRED" || (!user && !data);
  if (isSignedOutFallback) {
    return (
      <section className="mx-5 mt-6">
        <div className="mb-2 flex items-center gap-2 px-1">
          <h2 className="font-display text-lg font-bold text-pearl">{t("tabs.profile.weeklyMomentum")}</h2>
          <span className="rounded-full border border-emerald-glow/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            {t("tabs.profile.byAi")}
          </span>
        </div>
        <div className="rounded-2xl border border-emerald-core/25 bg-card/60 p-5 text-center backdrop-blur-md">
          <p className="font-display text-base font-bold text-pearl">
            {t("tabs.profile.signInToUnlock")}
          </p>
          <p className="mx-auto mt-1.5 max-w-xs text-[12px] leading-snug text-mist">
            {(data as any)?.error ??
              "Six guided missions across sport and deen, refreshed every week."}
          </p>
          <div className="mt-3 grid grid-cols-3 gap-1.5 opacity-60">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                aria-hidden
                className="h-10 rounded-lg border border-emerald-core/20 bg-emerald-core/5"
              />
            ))}
          </div>
          <Link
            to="/login"
            className="mt-4 inline-flex items-center justify-center rounded-full border border-emerald-glow/40 bg-emerald-core/15 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/25"
          >
            {t("tabs.profile.signIn")}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-5 mt-6">
      <XpFlyUpLayer bursts={bursts} />

      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-lg font-bold text-pearl">{t("tabs.profile.weeklyMomentum")}</h2>
          <span className="rounded-full border border-emerald-glow/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            {t("tabs.profile.byAi")}
          </span>
        </div>
        <button
          onClick={() => {
            if (planLocked) {
              toast("Your plan is set for the week.", {
                description: refreshCountdown
                  ? `Next AI Surge unlocks in ${refreshCountdown}. Use this one with full presence.`
                  : "A fresh plan unlocks at the start of next week.",
              });
              return;
            }
            refetch();
          }}
          disabled={isFetching || planLocked || capped}
          title={
            planLocked
              ? refreshCountdown
                ? `Next AI Surge unlocks in ${refreshCountdown}`
                : "New plan unlocks next week"
              : capped
                ? "Monthly plan limit reached"
                : "Refresh plan"
          }
          className="flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-core/15 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/25 disabled:opacity-60"
          aria-label={
            planLocked && refreshCountdown
              ? `Next AI Surge unlocks in ${refreshCountdown}`
              : "Refresh plan"
          }
        >
          {isFetching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {isFetching
            ? "Refreshing"
            : planLocked
              ? refreshCountdown
                ? `Unlocks in ${refreshCountdown}`
                : "Locked"
              : capped
                ? "Capped"
                : "Refresh plan"}
        </button>
      </div>

      <motion.div
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={reduced ? undefined : { opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[24px] border border-border/70 bg-card/70 p-5 backdrop-blur-md shadow-depth-2"
      >
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-glow/60 to-transparent" />
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-emerald shadow-emerald-soft">
            <Brain className="h-5 w-5 text-onyx" />
          </div>
          <div className="flex-1 min-w-0">
            {isFetching && !plan && (
              <div className="space-y-2">
                <div className="h-4 w-2/3 animate-pulse rounded bg-mist/20" />
                <div className="h-3 w-full animate-pulse rounded bg-mist/10" />
                <div className="h-3 w-5/6 animate-pulse rounded bg-mist/10" />
              </div>
            )}
            {plan && (
              <>
                <p className="font-display text-base font-bold text-pearl">{plan.headline}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-pearl/85">{plan.summary}</p>
                {whyDeen && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-glow/30 bg-emerald-core/10 px-3 py-2">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
                    <p className="text-[11px] leading-relaxed text-pearl/80">
                      <span className="font-bold uppercase tracking-[0.18em] text-emerald-glow">
                        Why this plan ·{" "}
                      </span>
                      {whyDeen}
                    </p>
                  </div>
                )}
              </>
            )}
            {(data as any)?.error && !plan && (
              <div className="space-y-2">
                <p className="text-[12px] text-mist">{(data as any).error}</p>
                {(data as any)?.source === "error" && (
                  <button
                    type="button"
                    onClick={() => refetch()}
                    disabled={isFetching}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-glow/40 bg-emerald-core/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-glow hover:bg-emerald-core/20 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} />
                    {isFetching ? "Retrying…" : "Retry"}
                  </button>
                )}
              </div>
            )}
          </div>
          {plan && totalItems > 0 && (
            <CompletionRing
              size={60}
              pct={progressPct}
              done={doneItems}
              total={totalItems}
              showMilestone={milestoneUnlocked}
            />
          )}
        </div>

        {plan && totalItems > 0 && (
          <div className="mt-4">
            <div className="flex items-baseline justify-between">
              <p className="font-display text-[10px] uppercase tracking-[0.28em] text-mist">
                {t("tabs.profile.weeklyProgress")}
              </p>
              {encouragement && <p className="text-[11px] text-pearl/70 italic">{encouragement}</p>}
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-border/60 bg-background/60">
              <motion.div
                className="h-full rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow), var(--gold))",
                }}
                initial={reduced ? false : { width: 0 }}
                animate={{ width: `${progressPct}%` }}
                transition={reduced ? { duration: 0 } : { duration: 0.8 }}
              />
            </div>
          </div>
        )}

        {plan && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <PlanColumn
              title={t("tabs.profile.columnSport")}
              icon={Dumbbell}
              tone="emerald"
              category="sport"
              items={sport}
              doneSet={doneSet}
              pendingKeys={pendingKeys}
              onMissionClick={onMissionClick}
              reduced={!!reduced}
            />
            <PlanColumn
              title={t("tabs.profile.columnDeen")}
              icon={Moon}
              tone="gold"
              category="deen"
              items={deen}
              doneSet={doneSet}
              pendingKeys={pendingKeys}
              onMissionClick={onMissionClick}
              reduced={!!reduced}
            />
          </div>
        )}

        {milestoneUnlocked && totalItems > 0 && (
          <MilestoneCard
            reduced={!!reduced}
            animateEntry={milestoneJustUnlocked && !milestoneSeen}
          />
        )}
      </motion.div>

      <NextWeekPreview countdown={planLocked ? refreshCountdown : null} />
      <MembersOnlyMissionsSlot userId={user?.id} />
    </section>
  );
}

function MilestoneCard({ reduced, animateEntry }: { reduced: boolean; animateEntry: boolean }) {
  const { t } = useI18n();
  // Entry animation runs ONLY for the unlock event. Back-nav / refresh
  // (animateEntry === false) shows the card in its final state immediately.
  const shouldEnter = animateEntry && !reduced;
  return (
    <motion.div
      initial={shouldEnter ? { opacity: 0, y: 8, scale: 0.98 } : false}
      animate={shouldEnter ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={shouldEnter ? { duration: 0.6, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}
      className="relative mt-4 overflow-hidden rounded-2xl border border-gold/50 p-[1px]"
      style={{
        background:
          "linear-gradient(135deg, oklch(var(--gold) / 0.85), oklch(var(--gold) / 0.35) 35%, oklch(var(--emerald-core) / 0.5) 65%, oklch(var(--gold) / 0.8))",
      }}
    >
      <div className="relative overflow-hidden rounded-[15px] bg-onyx/85 p-4">
        {/* Metallic sheen — static per motion policy */}
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-gold/40 bg-gold/15 shadow-[0_0_24px_oklch(var(--gold)/0.45)]">
            <Trophy className="h-5 w-5 text-gold" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-display text-sm font-bold tracking-wide text-pearl">
              {t("tabs.profile.weeklyMilestone")}
            </p>
            <p className="text-[11px] text-mist">
              {t("tabs.profile.missionsComplete")} <span className="font-semibold text-gold">+150 XP</span>{" "}
              awarded.
            </p>
          </div>
          <MilestoneShareButton xp={150} />
        </div>
        <MilestoneCelebration active={animateEntry} reduced={reduced} />
      </div>
    </motion.div>
  );
}

function CheckBox({ checked, tone }: { checked: boolean; tone: "emerald" | "gold" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid h-5 w-5 shrink-0 place-items-center rounded-md border transition",
        checked
          ? tone === "gold"
            ? "border-gold bg-gold text-onyx"
            : "border-emerald-glow bg-emerald-glow text-onyx"
          : "border-border bg-background/60 text-transparent",
      )}
    >
      <Check className="h-3 w-3" />
    </span>
  );
}

function PlanColumn({
  title,
  icon: Icon,
  tone,
  category,
  items,
  doneSet,
  pendingKeys,
  onMissionClick,
  reduced,
}: {
  title: string;
  icon: any;
  tone: "emerald" | "gold";
  category: "sport" | "deen";
  items: Array<{ title: string; detail: string; xp?: number; pillar?: string }>;
  doneSet: Set<string>;
  pendingKeys: Set<string>;
  onMissionClick: (
    e: React.MouseEvent<HTMLButtonElement>,
    category: "sport" | "deen",
    title: string,
    xp: number,
    currentlyDone: boolean,
  ) => void;
  reduced: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-background/40 p-3">
      <div
        className={cn(
          "mb-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em]",
          tone === "gold"
            ? "border-gold/40 bg-gold/10 text-gold"
            : "border-emerald-glow/40 bg-emerald-core/10 text-emerald-glow",
        )}
      >
        <Icon className="h-3 w-3" /> {title}
      </div>
      <ul className="space-y-2">
        {items.map((it, i) => {
          const done = doneSet.has(`${category}:${it.title}`);
          const pending = pendingKeys.has(`${category}:${it.title}`);
          const locked = done || pending;
          const xp = Math.max(15, Math.min(25, Math.round(it.xp ?? 20)));
          return (
            <li key={i}>
              <motion.button
                type="button"
                onClick={(e) => onMissionClick(e, category, it.title, xp, done)}
                disabled={locked}
                aria-disabled={locked}
                aria-busy={pending}
                whileTap={reduced || locked ? undefined : { scale: 0.97 }}
                className={cn(
                  "group relative flex w-full items-start gap-2 overflow-hidden rounded-xl p-2.5 text-left transition",
                  done
                    ? tone === "gold"
                      ? "bg-gold/10 cursor-default"
                      : "bg-emerald-core/15 cursor-default"
                    : "bg-card/60 hover:bg-card",
                )}
              >
                {/* Tap FX — emerald pulse for sport, gold halo for deen */}
                {!done && !reduced && (
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-active:opacity-100",
                      tone === "gold"
                        ? "bg-[radial-gradient(circle_at_center,oklch(var(--gold)/0.35),transparent_70%)]"
                        : "bg-[radial-gradient(circle_at_center,oklch(var(--emerald-glow)/0.35),transparent_70%)]",
                    )}
                  />
                )}
                <CheckBox checked={done} tone={tone} />
                <div className="relative min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={cn(
                        "font-display text-[12px] font-semibold",
                        done ? "text-pearl/60 line-through" : "text-pearl",
                      )}
                    >
                      {it.title}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 font-mono text-[10px]",
                        done ? "text-mist" : tone === "gold" ? "text-gold" : "text-emerald-glow",
                      )}
                    >
                      {done ? <Lock className="h-3 w-3 inline" /> : `+${xp}`}
                    </span>
                  </div>
                  <p
                    className={cn("text-[11px] leading-relaxed", done ? "text-mist" : "text-mist")}
                  >
                    {it.detail}
                  </p>
                  {it.pillar && (
                    <p
                      className={cn(
                        "mt-1 text-[9px] font-bold uppercase tracking-[0.22em]",
                        done
                          ? "text-mist"
                          : tone === "gold"
                            ? "text-gold/80"
                            : "text-emerald-glow/80",
                      )}
                    >
                      {it.pillar}
                    </p>
                  )}
                </div>
              </motion.button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type FeedItem = {
  id: string;
  reason: string;
  amount: number;
  created_at: string;
  metadata?: { title?: string } | null;
};
type FeedRow =
  | { kind: "single"; item: FeedItem }
  | {
      kind: "group";
      reason: string;
      items: FeedItem[];
      total: number;
      latest: string;
    };

const PREVIEW_COUNT = 5;
const GROUP_WINDOW_MS = 1000 * 60 * 60 * 24; // group same-reason items within 24h

function groupFeed(items: FeedItem[]): FeedRow[] {
  const rows: FeedRow[] = [];
  for (const it of items) {
    const last = rows[rows.length - 1];
    if (
      last &&
      ((last.kind === "single" &&
        last.item.reason === it.reason &&
        Math.abs(new Date(last.item.created_at).getTime() - new Date(it.created_at).getTime()) <
          GROUP_WINDOW_MS) ||
        (last.kind === "group" &&
          last.reason === it.reason &&
          Math.abs(new Date(last.latest).getTime() - new Date(it.created_at).getTime()) <
            GROUP_WINDOW_MS))
    ) {
      if (last.kind === "single") {
        rows[rows.length - 1] = {
          kind: "group",
          reason: it.reason,
          items: [last.item, it],
          total: last.item.amount + it.amount,
          latest: last.item.created_at,
        };
      } else {
        last.items.push(it);
        last.total += it.amount;
      }
    } else {
      rows.push({ kind: "single", item: it });
    }
  }
  return rows;
}

const XP_PREFS_KEY = "ilwir.xpFeed.prefs.v1";
type XpPrefs = { filter: string; sort: "newest" | "oldest"; compact: boolean };
function loadPrefs(): XpPrefs {
  if (typeof window === "undefined") return { filter: "all", sort: "newest", compact: true };
  try {
    const raw = localStorage.getItem(XP_PREFS_KEY);
    if (!raw) return { filter: "all", sort: "newest", compact: true };
    const p = JSON.parse(raw);
    return {
      filter: typeof p.filter === "string" ? p.filter : "all",
      sort: p.sort === "oldest" ? "oldest" : "newest",
      compact: typeof p.compact === "boolean" ? p.compact : true,
    };
  } catch {
    return { filter: "all", sort: "newest", compact: true };
  }
}

function XpActivityFeed() {
  const { t } = useI18n();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const reduced = useReducedMotion();
  const initial = useMemo(loadPrefs, []);
  const [filter, setFilter] = useState(initial.filter);
  const [sort, setSort] = useState<"newest" | "oldest">(initial.sort);
  const [expanded, setExpanded] = useState(false);
  const [compact, setCompact] = useState(initial.compact);
  const [pendingNew, setPendingNew] = useState(0);
  const fn = useServerFn(getXpFeedPage);
  const reasons = FEED_FILTERS.find((x) => x.key === filter)?.reasons ?? [];

  // Persist prefs
  useEffect(() => {
    try {
      localStorage.setItem(XP_PREFS_KEY, JSON.stringify({ filter, sort, compact }));
    } catch {}
  }, [filter, sort, compact]);

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useInfiniteQuery({
    queryKey: ["xp-feed", user?.id, filter, sort],
    enabled: !!user,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      callServerFnWithRetry<any>(
        "getXpFeedPage",
        () =>
          fn({
            data: {
              cursor: pageParam,
              limit: 30,
              reasons: reasons.length ? reasons : null,
              sort,
            },
          }),
        {
          fallback: {
            items: [],
            nextCursor: null,
            error: "XP feed temporarily unavailable.",
            fallback: true as const,
          },
          maxRetries: 2,
        },
      ),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 15_000,
    retry: false,
  });

  const items: FeedItem[] = useMemo(
    () => (data?.pages ?? []).flatMap((p: any) => p.items ?? []),
    [data],
  );
  const rows = useMemo(() => groupFeed(items), [items]);
  const previewRows = rows.slice(0, clampLen(PREVIEW_COUNT, rows.length));
  const moreRows = rows.slice(PREVIEW_COUNT);
  const overflowCount = Math.max(0, items.length - PREVIEW_COUNT);

  // Realtime: count new xp_events while collapsed; invalidate feed query on insert.
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase.channel(`xp-feed-${user.id}`).on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "xp_events",
        filter: `user_id=eq.${user.id}`,
      },
      () => {
        queryClient.invalidateQueries({ queryKey: ["xp-feed", user.id] });
        if (!expanded) setPendingNew((n) => Math.min(n + 1, 99));
      },
    );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [user?.id, expanded, queryClient]);

  // Lazy load only when expanded
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage || !expanded) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, expanded]);

  // Scroll preservation: keep the toggle button at the same viewport y across expand/collapse
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const preToggleTop = useRef<number | null>(null);
  const onToggleExpand = () => {
    preToggleTop.current = toggleRef.current?.getBoundingClientRect().top ?? null;
    setExpanded((v) => {
      const next = !v;
      if (next) setPendingNew(0);
      return next;
    });
  };
  useLayoutEffect(() => {
    if (preToggleTop.current == null) return;
    const after = toggleRef.current?.getBoundingClientRect().top ?? null;
    if (after != null) {
      const delta = after - preToggleTop.current;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "auto" });
    }
    preToggleTop.current = null;
  }, [expanded]);

  // Keyboard nav for filter tablist
  const onFilterKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End")
      return;
    e.preventDefault();
    const last = FEED_FILTERS.length - 1;
    let next = idx;
    if (e.key === "ArrowRight") next = idx === last ? 0 : idx + 1;
    if (e.key === "ArrowLeft") next = idx === 0 ? last : idx - 1;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = last;
    const key = FEED_FILTERS[next].key;
    setFilter(key);
    setExpanded(false);
    requestAnimationFrame(() => {
      const btn = document.getElementById(`xp-filter-${key}`) as HTMLButtonElement | null;
      btn?.focus();
    });
  };

  const totalLabel = `${items.length}${hasNextPage ? "+" : ""} ${items.length === 1 ? "Activity" : "Activities"}`;
  const regionId = "xp-activity-collapsible";

  return (
    <section aria-labelledby="xp-activity-heading" role="region">
      <div className="mt-6 flex items-end justify-between gap-3 px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="xp-activity-heading" className="font-display text-lg font-bold text-pearl">
              {t("tabs.profile.xpActivity")}
            </h2>
            <span className="rounded-full border border-emerald-glow/40 bg-emerald-core/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-glow">
              {totalLabel}
            </span>
            {!expanded && pendingNew > 0 && (
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 320, damping: 22 }}
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1 rounded-full border border-emerald-glow/60 bg-emerald-glow/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-glow shadow-[0_0_14px_rgba(74,222,128,0.4)]"
              >
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-glow opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-glow" />
                </span>
                {pendingNew} new
              </motion.span>
            )}
          </div>
          <p className="text-[12px] text-mist">{t("tabs.profile.identitySubtitle")}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCompact((c) => !c)}
            className="rounded-full border border-border bg-card/60 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist hover:text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            aria-label={compact ? "Switch to cozy density" : "Switch to compact density"}
            aria-pressed={compact}
          >
            {compact ? "Compact" : "Cozy"}
          </button>
          <button
            type="button"
            onClick={() => setSort((s) => (s === "newest" ? "oldest" : "newest"))}
            className="flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist hover:text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            aria-label={`Sort ${sort === "newest" ? "newest first" : "oldest first"} — click to toggle`}
          >
            <ArrowUpDown className="h-3 w-3" /> {sort}
          </button>
        </div>
      </div>

      <div
        className="mt-3 flex gap-2 overflow-x-auto px-5 pb-1"
        role="tablist"
        aria-label={t("tabs.profile.filterXpAria")}
      >
        {FEED_FILTERS.map((f, i) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              id={`xp-filter-${f.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onKeyDown={(e) => onFilterKeyDown(e, i)}
              onClick={() => {
                setFilter(f.key);
                setExpanded(false);
              }}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow",
                active
                  ? "border-emerald-glow bg-emerald-core/20 text-emerald-glow"
                  : "border-border bg-card/40 text-mist hover:text-pearl",
              )}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      <div className="mx-5 mt-3 overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur-xl">
        {isLoading && <div className="px-5 py-6 text-center text-[12px] text-mist">{t("tabs.profile.loading")}</div>}
        {!isLoading && rows.length === 0 && (
          <div className="px-5 py-6 text-center text-[12px] text-mist">
            {t("tabs.profile.noXpForFilter")}
          </div>
        )}

        <ul className="divide-y divide-border/60">
          {previewRows.map((row, i) => (
            <FeedRowItem key={rowKey(row, i)} row={row} compact={compact} />
          ))}
        </ul>

        <AnimatePresence initial={false}>
          {expanded && moreRows.length > 0 && (
            <motion.div
              id={regionId}
              key="more"
              initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 220, damping: 28 }}
              className="overflow-hidden border-t border-border/60"
            >
              <VirtualizedRows rows={moreRows} compact={compact} />
              <div ref={sentinelRef} />
              {isFetchingNextPage && (
                <div className="flex items-center justify-center px-4 py-3">
                  <Loader2 className="h-4 w-4 animate-spin text-mist" />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {(rows.length > PREVIEW_COUNT || hasNextPage) && (
          <div className="flex items-center justify-center border-t border-border/60 px-4 py-3">
            <button
              ref={toggleRef}
              type="button"
              onClick={onToggleExpand}
              aria-expanded={expanded}
              aria-controls={regionId}
              className="rounded-full border border-emerald-glow/40 bg-emerald-core/10 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow transition hover:bg-emerald-core/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            >
              {expanded
                ? "Collapse"
                : `Show more${overflowCount > 0 ? ` · ${overflowCount}${hasNextPage ? "+" : ""}` : ""}`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function VirtualizedRows({ rows, compact }: { rows: FeedRow[]; compact: boolean }) {
  const { t } = useI18n();
  const parentRef = useRef<HTMLDivElement | null>(null);
  const estimate = compact ? 52 : 64;
  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => estimate,
    overscan: 8,
  });
  // Cap height around ~7 rows so the page doesn't grow unbounded; inner scroll virtualizes.
  const maxH = Math.min(rows.length * estimate, estimate * 7 + 16);
  return (
    <div
      ref={parentRef}
      style={{ height: maxH }}
      className="overflow-y-auto"
      role="list"
      aria-label={t("tabs.profile.olderXpAria")}
    >
      <div
        style={{
          height: virt.getTotalSize(),
          position: "relative",
          width: "100%",
        }}
      >
        {virt.getVirtualItems().map((vi) => {
          const row = rows[vi.index];
          return (
            <div
              key={rowKey(row, vi.index)}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${vi.start}px)`,
              }}
              className="border-b border-border/60 last:border-b-0"
            >
              <FeedRowItem row={row} compact={compact} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function clampLen(n: number, len: number) {
  return Math.min(n, len);
}
function rowKey(row: FeedRow, i: number) {
  return row.kind === "single" ? row.item.id : `g-${row.reason}-${row.latest}-${i}`;
}

function FeedRowItem({ row, compact }: { row: FeedRow; compact: boolean }) {
  const { t } = useI18n();
  const reason = row.kind === "single" ? row.item.reason : row.reason;
  const meta = REASON_META[reason] ?? REASON_META.manual;
  const displayLabel = meta.labelKey ? t(meta.labelKey) : meta.label;
  const Icon = meta.icon;
  const amount = row.kind === "single" ? row.item.amount : row.total;
  const when = row.kind === "single" ? row.item.created_at : row.latest;
  const subtitle = row.kind === "single" ? row.item.metadata?.title : undefined;
  const count = row.kind === "group" ? row.items.length : 0;
  const pad = compact ? "px-4 py-2" : "px-4 py-3";
  const iconSize = compact ? "h-8 w-8" : "h-9 w-9";

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn("flex items-center gap-3", pad)}
    >
      <div
        className={cn(
          "grid place-items-center rounded-xl",
          iconSize,
          meta.tone === "gold" ? "bg-gold/15 text-gold" : "bg-emerald-core/15 text-emerald-glow",
        )}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="truncate font-display text-sm font-semibold text-pearl">
          {count > 1 ? `${pluralLabel(displayLabel)} ×${count}` : displayLabel}
        </p>
        <p className="truncate text-[11px] text-mist">
          {subtitle && count <= 1 ? <span className="text-pearl/70">{subtitle} · </span> : null}
          {timeAgo(when)}
        </p>
      </div>
      <p
        className={cn(
          "font-mono text-sm font-bold tabular-nums",
          amount >= 0 ? "text-emerald-glow" : "text-destructive",
        )}
      >
        {amount >= 0 ? "+" : ""}
        {amount} XP
      </p>
    </motion.li>
  );
}

function pluralLabel(label: string) {
  // crude pluralization for grouped row titles
  if (/done$/i.test(label)) return label.replace(/done$/i, "completed");
  if (/joined a session$/i.test(label)) return "Sessions joined";
  if (/hosted a session$/i.test(label)) return "Sessions hosted";
  if (/attended bonus$/i.test(label)) return "Attendance bonuses";
  if (/prayer logged$/i.test(label)) return "Prayers logged";
  if (/streak bonus$/i.test(label)) return "Streak bonuses";
  if (/match mvp$/i.test(label)) return "MVP awards";
  return label;
}

function ReminderSettingsCard({ profile }: { profile: any }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const fn = useServerFn(updateReminderSettings);
  const browserTz =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const [mounted, setMounted] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    setMounted(true);
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const [time, setTime] = useState<string>(profile?.reminder_time?.slice(0, 5) ?? "09:00");
  const [tz, setTz] = useState<string>(profile?.reminder_timezone ?? browserTz);
  const [enabled, setEnabled] = useState<boolean>(profile?.reminders_enabled ?? true);
  const [frequency, setFrequency] = useState<"daily" | "once">(
    profile?.reminder_frequency ?? "daily",
  );
  const [expiryDays, setExpiryDays] = useState<number>(profile?.expiry_alert_days ?? 7);
  const [expiryAlertsEnabled, setExpiryAlertsEnabled] = useState<boolean>(
    profile?.reward_expiry_alerts_enabled ?? true,
  );
  const [expiryChannel, setExpiryChannel] = useState<"in_app" | "email" | "push">(
    profile?.expiry_alert_channel ?? "in_app",
  );
  const [prayerOn, setPrayerOn] = useState<boolean>(profile?.prayer_reminders_enabled ?? true);
  const [checkinOn, setCheckinOn] = useState<boolean>(profile?.checkin_reminders_enabled ?? true);

  useEffect(() => {
    if (!profile) return;
    setTime(profile.reminder_time?.slice(0, 5) ?? "09:00");
    setTz(profile.reminder_timezone ?? browserTz);
    setEnabled(profile.reminders_enabled ?? true);
    setFrequency(profile.reminder_frequency ?? "daily");
    setExpiryDays(profile.expiry_alert_days ?? 7);
    setExpiryAlertsEnabled(profile.reward_expiry_alerts_enabled ?? true);
    setExpiryChannel(profile.expiry_alert_channel ?? "in_app");
    setPrayerOn(profile.prayer_reminders_enabled ?? true);
    setCheckinOn(profile.checkin_reminders_enabled ?? true);
  }, [profile, browserTz]);

  const save = useMutation({
    mutationFn: () =>
      fn({
        data: {
          reminder_time: time,
          reminder_timezone: tz,
          reminders_enabled: enabled,
          reminder_frequency: frequency,
          expiry_alert_days: expiryDays,
          reward_expiry_alerts_enabled: expiryAlertsEnabled,
          expiry_alert_channel: expiryChannel,
          prayer_reminders_enabled: prayerOn,
          checkin_reminders_enabled: checkinOn,
        },
      }),
    onSuccess: (r: any) => {
      if (r?.ok === false) {
        showServerFnErrorToast({
          title: "Could not save",
          error: r.error,
          correlationId: r.correlationId,
          failedStep: r.failedStep,
        });
      } else {
        toast.success("Reminder settings saved");
        setNowTick(Date.now()); // refresh "next reminder" preview immediately
        qc.invalidateQueries({ queryKey: ["identity", user?.id] });
      }
    },
    onError: (e: any) =>
      showServerFnErrorToast({
        title: "Could not save",
        error: e?.message ?? e?.error,
        correlationId: e?.correlationId,
        failedStep: e?.failedStep,
      }),
  });

  // Common timezone shortlist; user can also paste any IANA tz.
  const tzOptions = useMemo(() => {
    const base = [
      "UTC",
      "Asia/Kuala_Lumpur",
      "Asia/Singapore",
      "Asia/Jakarta",
      "Asia/Dubai",
      "Asia/Karachi",
      "Asia/Riyadh",
      "Asia/Istanbul",
      "Europe/London",
      "Europe/Paris",
      "America/New_York",
      "America/Los_Angeles",
      "Australia/Sydney",
    ];
    if (browserTz && !base.includes(browserTz)) base.unshift(browserTz);
    return base;
  }, [browserTz]);

  // Live "next reminder" preview computed in the selected timezone.
  // DST-correct by computing the tz offset *at the target moment*, with one refinement pass.
  const nextReminder = useMemo(() => {
    if (!enabled) return null;
    const m = /^(\d{2}):(\d{2})$/.exec(time);
    if (!m) return null;
    const targetH = +m[1],
      targetMin = +m[2];

    // tz offset (minutes east of UTC) at any instant `ms` for IANA `tz`.
    const tzOffsetMin = (ms: number, zone: string): number | null => {
      try {
        const parts = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          hour12: true,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).formatToParts(new Date(ms));
        const get = (t: string) => +(parts.find((p) => p.type === t)?.value ?? "0");
        const asUtc = Date.UTC(
          get("year"),
          get("month") - 1,
          get("day"),
          get("hour"),
          get("minute"),
          get("second"),
        );
        return Math.round((asUtc - ms) / 60000);
      } catch {
        return null;
      }
    };

    // Today's local date in the selected tz.
    let parts: Intl.DateTimeFormatPart[];
    try {
      parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour12: true,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).formatToParts(new Date(nowTick));
    } catch {
      return null;
    }
    const get = (t: string) => +(parts.find((p) => p.type === t)?.value ?? "0");
    const y = get("year"),
      mo = get("month"),
      d = get("day");
    const h = get("hour"),
      mi = get("minute");
    const localMins = h * 60 + mi;
    const targetMins = targetH * 60 + targetMin;

    const buildTrigger = (addDays: number): number => {
      // Two-step correction handles DST transitions cleanly.
      const naive = Date.UTC(y, mo - 1, d + addDays, targetH, targetMin);
      const off1 = tzOffsetMin(naive, tz) ?? 0;
      const guess = naive - off1 * 60000;
      const off2 = tzOffsetMin(guess, tz) ?? off1;
      return naive - off2 * 60000;
    };

    let triggerMs = buildTrigger(localMins >= targetMins ? 1 : 0);

    // For "once per week" frequency, jump forward to the next ISO Monday in the selected tz.
    if (frequency === "once") {
      // ISO weekday in tz (1=Mon..7=Sun) of the trigger date itself.
      const tParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        weekday: "short",
      }).formatToParts(new Date(triggerMs));
      const wd = tParts.find((p) => p.type === "weekday")?.value ?? "Mon";
      const map: Record<string, number> = {
        Mon: 1,
        Tue: 2,
        Wed: 3,
        Thu: 4,
        Fri: 5,
        Sat: 6,
        Sun: 7,
      };
      const wIdx = map[wd] ?? 1;
      const daysToMon = wIdx === 1 ? 0 : 8 - wIdx; // 0 if already Monday
      if (daysToMon > 0) triggerMs = buildTrigger((localMins >= targetMins ? 1 : 0) + daysToMon);
    }

    const dateStr = new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(triggerMs));
    const diffMs = triggerMs - nowTick;
    const totalMins = Math.max(0, Math.round(diffMs / 60_000));
    const days = Math.floor(totalMins / 1440);
    const hrs = Math.floor((totalMins % 1440) / 60);
    const mins = totalMins % 60;
    const inLabel =
      days > 0 ? `in ${days}d ${hrs}h` : hrs >= 1 ? `in ${hrs}h ${mins}m` : `in ${mins}m`;
    return { dateStr, inLabel, days };
  }, [enabled, time, tz, frequency, nowTick]);

  return (
    <section className="mx-5 mt-6">
      <div className="mb-2 flex items-center gap-2 px-1">
        <Bell className="h-4 w-4 text-emerald-glow" />
        <h2 className="font-display text-lg font-bold text-pearl">{t("tabs.profile.dailyReminder")}</h2>
      </div>
      <div className="rounded-3xl border border-border bg-card/60 p-4 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-sm font-semibold text-pearl">
              Weekly Sport &amp; Deen nudge
            </p>
            <p className="text-[11px] text-mist">{t("tabs.profile.dailyReminderBody")}</p>
          </div>
          <button
            type="button"
            onClick={() => setEnabled((e) => !e)}
            className={cn(
              "relative h-6 w-11 rounded-full border transition",
              enabled ? "border-emerald-glow bg-emerald-core/40" : "border-border bg-background/60",
            )}
            aria-pressed={enabled}
          >
            <span
              className={cn(
                "absolute top-0.5 h-4 w-4 rounded-full bg-pearl transition-all",
                enabled ? "left-6" : "left-0.5",
              )}
            />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[10px] uppercase tracking-[0.2em] text-mist">{t("tabs.profile.time")}</span>
            <input
              type="time"
              value={time}
              disabled={!enabled}
              onChange={(e) => setTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-sm text-pearl disabled:opacity-50"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] uppercase tracking-[0.2em] text-mist">{t("tabs.profile.timezone")}</span>
            <select
              value={tz}
              disabled={!enabled}
              onChange={(e) => setTz(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background/60 px-2 py-2 text-sm text-pearl disabled:opacity-50"
            >
              {tzOptions.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[10px] uppercase tracking-[0.2em] text-mist">
              {t("tabs.profile.frequency")}
            </span>
            <select
              value={frequency}
              disabled={!enabled}
              onChange={(e) => setFrequency(e.target.value as "daily" | "once")}
              className="mt-1 w-full rounded-xl border border-border bg-background/60 px-2 py-2 text-sm text-pearl disabled:opacity-50"
            >
              <option value="daily">{t("tabs.profile.frequencyDaily")}</option>
              <option value="once">{t("tabs.profile.frequencyWeekly")}</option>
            </select>
          </label>
          <label className="block">
            <span className="block text-[10px] uppercase tracking-[0.2em] text-mist">
              {t("tabs.profile.rewardExpiryAlert")}
            </span>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={60}
                value={expiryDays}
                onChange={(e) => setExpiryDays(Math.max(1, Math.min(60, +e.target.value || 1)))}
                className="w-full rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-sm text-pearl"
              />
              <span className="text-[11px] text-mist">{t("tabs.profile.days")}</span>
            </div>
          </label>
        </div>

        {/* Independent reward-expiry alert controls */}
        <div className="mt-4 rounded-2xl border border-border/70 bg-background/40 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-pearl">{t("tabs.profile.rewardExpiryAlerts")}</p>
              <p className="text-[11px] text-mist">
                {t("tabs.profile.rewardExpiryBody")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setExpiryAlertsEnabled((e) => !e)}
              className={cn(
                "relative h-6 w-11 shrink-0 rounded-full border transition",
                expiryAlertsEnabled
                  ? "border-gold/60 bg-gold/30"
                  : "border-border bg-background/60",
              )}
              aria-pressed={expiryAlertsEnabled}
              aria-label={t("tabs.profile.toggleExpiryAria")}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-4 w-4 rounded-full bg-pearl transition-all",
                  expiryAlertsEnabled ? "left-6" : "left-0.5",
                )}
              />
            </button>
          </div>
          <div className="mt-3">
            <label className="block">
              <span className="block text-[10px] uppercase tracking-[0.2em] text-mist">
                {t("tabs.profile.deliveryChannel")}
              </span>
              <select
                value={expiryChannel}
                disabled={!expiryAlertsEnabled}
                onChange={(e) => setExpiryChannel(e.target.value as "in_app" | "email" | "push")}
                className="mt-1 w-full rounded-xl border border-border bg-background/60 px-2 py-2 text-sm text-pearl disabled:opacity-50"
              >
                <option value="in_app">{t("tabs.profile.inAppOnly")}</option>
              </select>
            </label>
          </div>
        </div>

        {/* Per-channel reminder toggles */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {[
            {
              key: "prayer",
              label: "Prayer (Salah) reminders",
              sub: "Gentle nudge at your reminder time.",
              value: prayerOn,
              set: setPrayerOn,
              Icon: DiamondIcon,
              tone: "emerald" as const,
            },
            {
              key: "checkin",
              label: "Session check-in reminders",
              sub: "Nudge before sessions you joined.",
              value: checkinOn,
              set: setCheckinOn,
              Icon: Calendar,
              tone: "gold" as const,
            },
          ].map((row) => (
            <div
              key={row.key}
              className={cn(
                "flex items-center gap-3 rounded-2xl border bg-background/40 px-3 py-3",
                row.value
                  ? row.tone === "gold"
                    ? "border-gold/40"
                    : "border-emerald-glow/40"
                  : "border-border",
              )}
            >
              <div
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                  row.tone === "gold"
                    ? "bg-gold/15 text-gold"
                    : "bg-emerald-core/15 text-emerald-glow",
                )}
              >
                <row.Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-sm font-semibold text-pearl">
                  {row.label}
                </p>
                <p className="truncate text-[11px] text-mist">{row.sub}</p>
              </div>
              <button
                type="button"
                onClick={() => row.set((v) => !v)}
                disabled={!enabled}
                className={cn(
                  "relative h-6 w-11 shrink-0 rounded-full border transition disabled:opacity-50",
                  row.value
                    ? row.tone === "gold"
                      ? "border-gold/60 bg-gold/30"
                      : "border-emerald-glow bg-emerald-core/40"
                    : "border-border bg-background/60",
                )}
                aria-pressed={row.value}
                aria-label={`Toggle ${row.label}`}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-pearl transition-all",
                    row.value ? "left-6" : "left-0.5",
                  )}
                />
              </button>
            </div>
          ))}
        </div>

        {mounted && nextReminder ? (
          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-glow/30 bg-emerald-core/10 px-3 py-3">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-emerald shadow-emerald-soft">
              <Bell className="h-4 w-4 text-onyx" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-[0.22em] text-emerald-glow">
                {t("tabs.profile.nextReminder")}
              </p>
              <p className="font-display text-sm font-bold text-pearl">{nextReminder.dateStr}</p>
              <p className="text-[11px] text-mist">
                {nextReminder.days === 0
                  ? "Today"
                  : nextReminder.days === 1
                    ? "Tomorrow"
                    : `In ${nextReminder.days} days`}{" "}
                · {nextReminder.inLabel} · {tz} · {frequency === "once" ? "Weekly" : "Daily"}
              </p>
            </div>
          </div>
        ) : !enabled ? (
          <p className="mt-4 rounded-xl border border-border bg-background/40 px-3 py-2 text-center text-[11px] text-mist">
            {t("tabs.profile.remindersOff")}
          </p>
        ) : null}

        <button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-emerald px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-60"
        >
          {save.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Bell className="h-3.5 w-3.5" />
          )}
          Save reminder
        </button>
      </div>
    </section>
  );
}

function Ring({
  label,
  value,
  suffix,
  tone,
  icon: Icon,
}: {
  label: string;
  value: number;
  suffix?: string;
  tone: "emerald" | "gold";
  icon: React.ComponentType<{ className?: string }>;
}) {
  const v = Math.max(0, Math.min(100, value));
  const c = tone === "gold" ? "var(--gold)" : "var(--emerald-glow)";
  return (
    <div className="rounded-2xl border border-border/70 bg-background/40 p-3 backdrop-blur-xl">
      <div className="relative mx-auto h-14 w-14">
        <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
          <circle
            cx="18"
            cy="18"
            r="15.5"
            fill="none"
            stroke="color-mix(in oklab, var(--border) 70%, transparent)"
            strokeWidth="3"
          />
          {v > 0 && (
          <motion.circle
            cx="18"
            cy="18"
            r="15.5"
            fill="none"
            stroke={c}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${(v / 100) * 97.4} 97.4`}
            initial={{ strokeDasharray: "0 97.4" }}
            animate={{ strokeDasharray: `${(v / 100) * 97.4} 97.4` }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
            style={{ filter: `drop-shadow(0 0 6px ${c})` }}
          />
          )}
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <Icon className={cn("h-4 w-4", tone === "gold" ? "text-gold" : "text-emerald-glow")} />
        </div>
      </div>
      <p
        className={cn(
          "mt-2 text-center font-display text-base font-bold",
          tone === "gold" ? "text-gold" : "text-pearl",
        )}
      >
        {value}
        {suffix ?? ""}
      </p>
      <p className="text-center text-[9px] uppercase leading-tight tracking-[0.12em] text-mist [overflow-wrap:anywhere]">{label}</p>
    </div>
  );
}

function formatAcceptedAt(iso: string | null | undefined) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function LegalAcceptanceCard({ profile }: { profile: any }) {
  const termsAt = profile?.terms_accepted_at as string | null | undefined;
  const { t } = useI18n();
  const privacyAt = profile?.privacy_accepted_at as string | null | undefined;
  const [busy, setBusy] = useState(false);
  const meId = useUserId();

  const acceptNow = async () => {
    setBusy(true);
    const now = new Date().toISOString();
    if (!meId) {
      setBusy(false);
      return;
    }
    const { error } = await supabase.from("profiles_private").upsert(
      {
        id: meId,
        terms_accepted_at: termsAt ?? now,
        privacy_accepted_at: privacyAt ?? now,
      },
      { onConflict: "id" },
    );
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Acceptance recorded.");
    // Soft refresh — the identity query will pick up new values on next focus.
    window.location.reload();
  };

  const missing = !termsAt || !privacyAt;
  const termsStr = formatAcceptedAt(termsAt);
  const privacyStr = formatAcceptedAt(privacyAt);

  return (
    <section className="mx-5 mt-6 overflow-hidden rounded-3xl border border-border bg-card shadow-elegant">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/15">
          <ShieldCheck className="h-4 w-4 text-emerald-glow" />
        </div>
        <div className="flex-1">
          <p className="font-display text-sm font-semibold text-pearl">{t("tabs.profile.legalAcceptance")}</p>
          <p className="text-[11px] text-mist">{t("tabs.profile.legalAcceptanceBody")}</p>
        </div>
      </div>

      <div className="divide-y divide-border">
        <a
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-background/40"
        >
          <FileText className="h-4 w-4 text-mist" />
          <div className="flex-1">
            <p className="text-[12px] font-semibold text-pearl">{t("tabs.profile.terms")}</p>
            <p className="text-[11px] text-mist">
              {termsStr ? (
                <>
                  {t("tabs.profile.accepted")}<span className="text-emerald-glow">{termsStr}</span>
                </>
              ) : (
                "Not yet recorded"
              )}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-mist" />
        </a>
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-background/40"
        >
          <Lock className="h-4 w-4 text-mist" />
          <div className="flex-1">
            <p className="text-[12px] font-semibold text-pearl">{t("tabs.profile.privacy")}</p>
            <p className="text-[11px] text-mist">
              {privacyStr ? (
                <>
                  {t("tabs.profile.accepted")}<span className="text-emerald-glow">{privacyStr}</span>
                </>
              ) : (
                "Not yet recorded"
              )}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-mist" />
        </a>
      </div>

      {missing && (
        <div className="border-t border-border bg-amber-500/5 px-4 py-3">
          <p className="text-[11px] leading-relaxed text-mist">
            {t("tabs.profile.noRecordedAcceptance")}
          </p>
          <button
            type="button"
            onClick={acceptNow}
            disabled={busy}
            className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-100 transition-colors hover:bg-emerald-400/20 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            Record acceptance
          </button>
        </div>
      )}
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Community Builder section — chip, breakdown, copy link, activity timeline
// ─────────────────────────────────────────────────────────────────────────
const MOOD_TAG: Record<string, { label: string; tone: "emerald" | "gold" }> = {
  joined: { label: "Joined", tone: "emerald" },
  squad_needed: { label: "Squad", tone: "emerald" },
  last_spots: { label: "Last spots", tone: "gold" },
  live: { label: "Live", tone: "gold" },
  mvp_completed: { label: "MVP", tone: "gold" },
};

function CommunityBuilderSection({
  builderQ,
  breakdownQ,
  timelineQ,
  latestLinkQ,
}: {
  builderQ: any;
  breakdownQ: any;
  timelineQ: any;
  latestLinkQ: any;
}) {
  const [copied, setCopied] = useState(false);
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const builder = builderQ.data;
  const hasError = builderQ.isError || breakdownQ.isError || timelineQ.isError;

  const copyLink = async () => {
    const d = latestLinkQ.data;
    if (!d?.token || !d?.sessionId) {
      toast.error(
        d?.needsShare
          ? "Share this session once to activate your invite link"
          : "Share a session first to generate your invite link",
      );
      return;
    }
    const base = buildSessionShareUrl({
      id: d.sessionId,
      slug: (d as any).slug ?? null,
    });
    const url = `${base}?r=${encodeURIComponent(d.token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Invite link copied");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy");
    }
  };

  return (
    <>
      <section className="mx-5 mt-4">
        <div className="relative overflow-hidden rounded-2xl border border-[var(--border-active-emerald)] bg-gradient-onyx p-4 shadow-depth-1">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-3xl"
            style={{ background: "oklch(0.68 0.16 158 / 0.25)" }}
          />
          {/* Header */}
          <div className="relative flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--border-active-emerald)] bg-card text-emerald-glow">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                Community Builder · Lv {builder?.level ?? 1}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-mist">
                {!mounted || builderQ.isLoading
                  ? "Loading your impact…"
                  : hasError
                    ? "Couldn't load stats"
                    : (builder?.referrals ?? 0) === 0
                      ? "Share a session to bring brothers in"
                      : `${builder!.referrals} brothers joined through your shares`}
              </p>
            </div>
            <div className="text-right">
              <p className="font-display text-base font-bold text-pearl leading-none">
                {builderQ.isLoading ? "·" : (builder?.shares ?? 0)}
              </p>
              <p className="text-[9px] uppercase tracking-[0.22em] text-mist">{t("tabs.profile.shares")}</p>
            </div>
          </div>

          {/* States */}
          {builderQ.isLoading && (
            <div className="relative mt-4 flex items-center gap-2 text-[11px] text-mist">
              <Loader2 className="h-3 w-3 animate-spin" /> {t("tabs.profile.loadingBuilder")}
            </div>
          )}
          {!builderQ.isLoading && hasError && (
            <div className="relative mt-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-[11px] text-rose-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="flex-1">
                <p className="font-semibold">{t("tabs.profile.builderStatsError")}</p>
                <button
                  onClick={() => {
                    builderQ.refetch();
                    breakdownQ.refetch();
                    timelineQ.refetch();
                    latestLinkQ.refetch();
                  }}
                  className="mt-1 inline-flex items-center gap-1 text-rose-100 underline-offset-2 hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> {t("tabs.profile.retry")}
                </button>
              </div>
            </div>
          )}
          {!builderQ.isLoading && !hasError && (builder?.shares ?? 0) === 0 && (
            <div className="relative mt-4 rounded-xl border border-emerald-core/30 bg-emerald-core/5 p-3">
              <p className="text-[11px] font-semibold text-pearl">{t("tabs.profile.noShares")}</p>
              <p className="mt-0.5 text-[10px] text-mist">
                {t("tabs.profile.noSharesBody")}
              </p>
            </div>
          )}

          {/* Copy invite link */}
          {!builderQ.isLoading && !hasError && (
            <div className="relative mt-3 flex items-center gap-2 rounded-xl border border-border bg-background/40 p-2.5">
              <Share2 className="h-3.5 w-3.5 text-emerald-glow" />
              <div className="min-w-0 flex-1">
                {/* Name the session the link points at. Without it there was no
                    way to notice the link was still aimed at a finished game. */}
                <p className="truncate text-[9px] uppercase tracking-[0.22em] text-mist">
                  {latestLinkQ.data?.title
                    ? `Invite link · ${latestLinkQ.data.title}`
                    : "Your invite link"}
                </p>
                <p className="truncate font-mono text-[11px] text-pearl">
                  {latestLinkQ.isLoading
                    ? "Loading…"
                    : latestLinkQ.data?.token
                      ? `${buildSessionShareUrl({ id: latestLinkQ.data.sessionId, slug: (latestLinkQ.data as any).slug ?? null })}?r=${encodeURIComponent(latestLinkQ.data.token)}`
                      : latestLinkQ.data?.needsShare
                        ? "— share this session once to activate your link —"
                        : "— share a session to generate one —"}
                </p>
                {latestLinkQ.data?.source === "past_share" ? (
                  <p className="mt-0.5 truncate text-[9px] text-mist">
                    {t("tabs.profile.pastSession")}
                  </p>
                ) : null}
              </div>
              {latestLinkQ.data?.needsShare && latestLinkQ.data?.sessionId ? (
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: latestLinkQ.data.sessionId }}
                  className="shrink-0 rounded-lg border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-glow"
                >
                  {t("tabs.profile.shareIt")}
                </Link>
              ) : (
                <button
                  onClick={copyLink}
                  disabled={!latestLinkQ.data?.token}
                  className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-core/40 bg-emerald-core/10 text-emerald-glow transition hover:bg-emerald-core/20 disabled:opacity-40"
                  aria-label={t("tabs.profile.copyInviteAria")}
                >
                  {copied ? (
                    <CheckIcon className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          )}

          {/* Per-mood breakdown */}
          {!builderQ.isLoading && !hasError && (builder?.shares ?? 0) > 0 && (
            <div id="community-builder-breakdown" className="relative mt-3 scroll-mt-24">
              <p className="mb-2 text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
                {t("tabs.profile.byMood")}
              </p>
              <div className="overflow-hidden rounded-xl border border-border/60">
                <table className="w-full text-[11px]">
                  <thead className="bg-background/40 text-[9px] uppercase tracking-[0.18em] text-mist">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-semibold">{t("tabs.profile.mood")}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">{t("tabs.profile.shares")}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">{t("tabs.profile.joined")}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">XP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownQ.isLoading ? (
                      <tr>
                        <td colSpan={4} className="px-2 py-3 text-center text-mist">
                          <Loader2 className="mx-auto h-3 w-3 animate-spin" />
                        </td>
                      </tr>
                    ) : (
                      (breakdownQ.data?.byMood ?? []).map((row: any) => {
                        const tag = MOOD_TAG[row.mood];
                        return (
                          <tr key={row.mood} className="border-t border-border/40">
                            <td className="px-2 py-1.5">
                              <span
                                className={cn(
                                  "rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em]",
                                  tag?.tone === "gold"
                                    ? "bg-gold/15 text-gold"
                                    : "bg-emerald-core/15 text-emerald-glow",
                                )}
                              >
                                {tag?.label ?? row.mood}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono text-pearl">
                              {row.shares}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono text-pearl">
                              {row.referrals}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono text-gold">
                              +{row.xp}
                            </td>
                          </tr>
                        );
                      })
                    )}
                    {breakdownQ.data && (
                      <tr className="border-t border-border bg-background/30">
                        <td className="px-2 py-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-mist">
                          {t("tabs.profile.total")}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-pearl">
                          {breakdownQ.data.totals.shares}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-pearl">
                          {breakdownQ.data.totals.referrals}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono font-bold text-gold">
                          +{breakdownQ.data.totals.xp}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {breakdownQ.data && breakdownQ.data.totals.builderBonus > 0 && (
                <p className="mt-1 text-[9px] uppercase tracking-[0.18em] text-gold">
                  Includes +{breakdownQ.data.totals.builderBonus} XP Community Builder bonus
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Activity timeline */}
      <section className="mx-5 mt-3">
        <p className="mb-2 px-1 text-[9px] font-bold uppercase tracking-[0.28em] text-mist">
          {t("tabs.profile.shareActivity")}
        </p>
        <div className="overflow-hidden rounded-2xl border border-border bg-card/60 backdrop-blur-xl">
          {timelineQ.isLoading ? (
            <div className="flex items-center gap-2 p-4 text-[11px] text-mist">
              <Loader2 className="h-3 w-3 animate-spin" /> {t("tabs.profile.loadingActivity")}
            </div>
          ) : timelineQ.isError ? (
            <div className="flex items-center gap-2 p-4 text-[11px] text-rose-200">
              <AlertTriangle className="h-3 w-3" /> {t("tabs.profile.activityError")}
            </div>
          ) : (timelineQ.data?.items?.length ?? 0) === 0 ? (
            <div className="p-4 text-[11px] text-mist">
              {t("tabs.profile.noShareActivity")}
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {((timelineQ.data?.items ?? []) as any[]).map((it) => {
                const tag = MOOD_TAG[it.mood];
                return (
                  <li key={`${it.kind}-${it.id}`} className="flex items-center gap-2.5 px-3 py-2.5">
                    <div
                      className={cn(
                        "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                        it.kind === "referral"
                          ? "bg-gold/15 text-gold"
                          : "bg-emerald-core/15 text-emerald-glow",
                      )}
                    >
                      {it.kind === "referral" ? (
                        <Users className="h-3.5 w-3.5" />
                      ) : (
                        <Share2 className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] text-pearl">
                        <span className="font-semibold">
                          {it.kind === "referral" ? "Brother joined" : "You shared"}
                        </span>
                        <span className="text-mist"> · {it.sessionTitle}</span>
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {tag && (
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.16em]",
                              tag.tone === "gold"
                                ? "bg-gold/15 text-gold"
                                : "bg-emerald-core/15 text-emerald-glow",
                            )}
                          >
                            {tag.label}
                          </span>
                        )}
                        {it.channel && (
                          <span className="rounded-full border border-border px-1.5 py-0.5 text-[8px] uppercase tracking-[0.16em] text-mist">
                            {it.channel}
                          </span>
                        )}
                        <span className="text-[9px] text-mist">{timeAgo(it.createdAt)}</span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
