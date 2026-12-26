import { SessionPremiumTitle, useSessionDocumentTitle } from "@/components/sessions/SessionPremiumTitle";
import { createFileRoute, notFound, redirect, Link, useNavigate } from "@tanstack/react-router";
import { withDeadline, SSR_SESSION_DEADLINE_MS } from "@/lib/ssr-deadline";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { StaffSessionChip } from "@/components/staff/StaffSessionChip";
import { GoldenBadge } from "@/components/sessions/GoldenBadge";
import { RsvpCard } from "@/components/sessions/RsvpCard";
import { HostAttendanceSettings } from "@/components/sessions/HostAttendanceSettings";
import { HostAttendanceOverview } from "@/components/sessions/HostAttendanceOverview";
import { AiConfirmCallsPanel } from "@/components/sessions/AiConfirmCallsPanel";
import { PrayerContextPanel } from "@/components/sessions/PrayerContextPanel";
import { GoldenHeroStrip } from "@/components/sessions/GoldenHeroStrip";
import { ClubFixtureHeader } from "@/components/sessions/ClubFixtureHeader";
import { getClubPublicPreview } from "@/lib/clubs.functions";
import { SessionReviewSection } from "@/components/reviews/SessionReviewSection";
import { SessionReviewList } from "@/components/reviews/SessionReviewList";
import type { SessionReviewSubmitResult } from "@/components/reviews/SessionReviewForm";
import { uploadReviewPhotosToGallery } from "@/lib/review-photos";
import { getReviewLocaleCopy } from "@/lib/review-i18n";
import {
  getSessionReviewState,
  submitSessionReview,
} from "@/lib/session-reviews.functions";

import { RsvpAuditTrail } from "@/components/sessions/RsvpAuditTrail";

import { ArenaLiveStrip } from "@/components/sessions/ArenaLiveStrip";
import { TeamSheetDrawer } from "@/components/sessions/TeamSheetDrawer";
import { GoldenStaffToggle } from "@/components/sessions/GoldenStaffToggle";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { trackVenueTrustLineClick } from "@/lib/venue-badge-analytics";

import { useVenueBadgeFallbackHint } from "@/lib/venue-badge-hint";
import { friendlyError } from "@/lib/friendly-error";
import { invalidateSessionListCaches } from "@/lib/session-cache";
import { formatSessionRangeLong } from "@/lib/format-datetime";
import { buildGoogleCalendarUrl, buildIcs, downloadIcs } from "@/lib/ics";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  MapPin,
  Calendar,
  Users,
  MessageCircle,
  Clock,
  ShieldCheck,
  ArrowRight,
  BadgeCheck,
} from "lucide-react";
import { ChampionCelebration } from "@/components/celebrate/ChampionCelebration";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { authBoot } from "@/lib/auth-boot";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useAuth } from "@/lib/auth";
import {
  actorChangedQueryResult,
  isActorChangedError,
  readForSessionActor,
} from "@/lib/session-query-actor";
import { APP_ORIGIN } from "@/lib/routes";
import { previewSessionById } from "@/lib/slug.functions";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";
import {
  cancelSession,
  cancelSessionAccessRequest,
  getMySessionAccessRequest,
  getMySessionAccessState,
  getSessionDetail,
  cancelSessionSeries,
  getSessionSeriesInfo,
  joinSession,
  leaveSession,
  markSessionValidationCelebrationSeen,
  redeemSessionInvite,
  requestSessionAccess,
  setMySessionPosition,
} from "@/lib/sessions.functions";
import {
  classifySessionDetail,
  shouldShowAuthWall,
  SESSION_DETAIL_SETTLE_DEADLINE_MS,
} from "@/lib/session-detail-state";
import { sessionSignInRedirect, shouldReturnSessionNotFound } from "@/lib/session-access-gate";
import { sessionAliasKind } from "@/lib/session-premium-route-alias";
import { evaluateSessionAccess } from "@/lib/session-access";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { isJoinRefusalCode, JOIN_REFUSAL_I18N_KEY } from "@/lib/sessions/join-refusal";
import { useI18n } from "@/lib/i18n";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SPLIT_HALVES_RELEASE_ENABLED, splitHalvesConfigSchema, splitHalvesTierLabel } from "@/lib/sessions/split-halves";
import { withSplitHalvesWhatsAppDetails } from "@/lib/sessions/split-halves-whatsapp-share";
import { useSessionSplitHalvesBadges } from "@/hooks/use-session-split-halves-badges";
import { SplitHalvesPriceChips } from "@/components/sessions/SplitHalvesPriceChips";
import {
  SessionDetailRecovery,
  Row,
  KickoffHero,
  ParticipantsSection,
  AdminManageSessionDebug,
} from "@/components/sessions/SessionDetailParts";
import { SessionDetailActionBar } from "@/components/sessions/SessionDetailActionBar";
import { HostQuickActions } from "@/components/sessions/HostQuickActions";
import { useSessionDetailRealtime } from "@/hooks/use-session-detail-realtime";
import { sessionPaymentGap } from "@/lib/session-payment-rules";

import { CapacityBar } from "@/components/sessions/CapacityBar";
import { DuaBeforeLeavingModal } from "@/components/sessions/DuaBeforeLeavingModal";
import { AddPhoneToJoinSheet } from "@/components/sessions/AddPhoneToJoinSheet";
import { SetCategoryToJoinSheet } from "@/components/sessions/SetCategoryToJoinSheet";
import { ShareSheet } from "@/components/sessions/ShareSheet";
import { PlayerShareSheet } from "@/components/sessions/PlayerShareSheet";
import YourTeamCallout from "@/components/sessions/YourTeamCallout";
import { PlayerHostWhatsAppConsent } from "@/components/sessions/PlayerHostWhatsAppConsent";
import { recordShareReferral } from "@/lib/player-share.functions";
import { trackShareEvent } from "@/lib/share-analytics";
import { installManageSessionHydrationProbe } from "@/lib/debug/manage-session-log";
import { SessionFullMoment } from "@/components/sessions/SessionGrowthMoments";
import {
  SessionChips,
  SessionChipsGrouped,
  toSessionChipInput,
} from "@/components/sessions/SessionChips";
import { PrivacyManagerSheet } from "@/components/sessions/PrivacyManagerSheet";
import { ManageSessionSheet } from "@/components/sessions/ManageSessionSheet";
import { CompletionScene } from "@/components/ui/ilwir";
import {
  getJoinStateCopy,
  isApprovalRequiredError,
  isPrivateAccessError,
} from "@/lib/session-access";
import { SessionInvitesSection } from "@/components/sessions/SessionInvitesSection";
import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";
import { MySessionAccessRequestsSection } from "@/components/sessions/MySessionAccessRequestsSection";
import { QrAttendancePass } from "@/components/sessions/QrAttendancePass";
import { SessionMvpBanner } from "@/components/sessions/SessionMvpBanner";
import { SessionDetailSkeleton } from "@/components/sessions/SessionDetailSkeleton";

import { CinematicPaymentStage } from "@/components/sessions/CinematicPaymentStage";
import { AwaitingApprovalCard } from "@/components/sessions/AwaitingApprovalCard";
import { ParticipantPaymentThread } from "@/components/sessions/ParticipantPaymentThread";
import { ApprovalCelebration } from "@/components/sessions/ApprovalCelebration";
import { getMyPayment } from "@/lib/payments-flow.functions";
import { JoinConfirmationScene } from "@/components/sessions/JoinConfirmationScene";
import { useSessionMotivations } from "@/hooks/use-session-motivations";
import { SAFE_SESSION_MOTIVATIONS } from "@/lib/session-motivation-labels";
import { track } from "@/lib/analytics";
import { DiamondIcon as SparklesIcon } from "@/components/ui/ilwir/DiamondIcon";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { BackButton } from "@/components/navigation/BackButton";
import { SessionWrapupCard } from "@/components/sessions/SessionWrapupCard";
import { SessionReviewCard } from "@/components/sessions/SessionReviewCard";
import { ReviewHeadsUpCard } from "@/components/sessions/review/ReviewHeadsUpCard";
import { HostReviewShareCard } from "@/components/sessions/review/HostReviewShareCard";
import { PlayerReviewCta } from "@/components/sessions/review/PlayerReviewCta";
import { reviewCardsFor } from "@/components/sessions/review/review-nudge-utils";
import { REVIEW_WINDOW_MS } from "@/lib/session-review/window";
import { HowThisSessionWorks } from "@/components/sessions/HowThisSessionWorks";
import { MatchdayInfo } from "@/components/sessions/MatchdayInfo";
import { VenuePrayerSurface } from "@/components/sessions/VenuePrayerSurface";
import { SessionQuickStrip } from "@/components/sessions/SessionQuickStrip";
import { HostToolsSection } from "@/components/sessions/HostToolsSection";
import {
  SessionLineupBlock,
  buildLineupShareText,
  useSessionLineupQuery,
} from "@/components/lineup/SessionLineupBlock";
import { PickSpotSheet, type PickSpot, type PickSpotDone } from "@/components/lineup/PickSpotSheet";
import { lineupSportSupported } from "@/components/lineup/TeamsLineupStep";
import { ShareLineupButton, YoureInSheet } from "@/components/lineup/YoureInSheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { tickFor, type TickPayment } from "@/lib/lineup/payment-tick";
import { lineupSlotLabel } from "@/lib/lineup/formations";

// A join that has not answered in twenty seconds is not going to.
const JOIN_TIMEOUT_MS = 20_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

installManageSessionHydrationProbe("route:sessions.$sessionId");

// Only a public-visibility verdict crosses the server boundary, never row data.
const sessionIsPublic = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().regex(UUID_RE) }).strict().parse(d))
  .handler(async ({ data }): Promise<boolean | null> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row, error } = await supabaseAdmin
        .from("sessions")
        .select("visibility")
        .eq("id", data.id)
        .maybeSingle();
      if (error) return null;
      return row?.visibility === "public";
    } catch {
      return null;
    }
  });

/**
 * Existence probe (D-340). Returns a boolean for a UUID, never row data.
 * Caller identity and visibility do not affect existence.
 * `null` means the read failed and the caller must not 404.
 */
const sessionIdExists = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().regex(UUID_RE) }).strict().parse(d))
  .handler(async ({ data }): Promise<boolean | null> => {
    try {
      // Privileged reads stay server-side and expose only existence.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row, error } = await supabaseAdmin
        .from("sessions")
        .select("id")
        .eq("id", data.id)
        .maybeSingle();
      if (error) return null;
      return row !== null;
    } catch {
      // Failed probes remain inconclusive, never a definitive denial/404.
      return null;
    }
  });

function SessionSectionBoundary({
  section,
  label,
  children,
}: {
  section: string;
  label: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <ReportingErrorBoundary
      source={`session-detail:${section}`}
      fallback={({ reset }) => (
        <div
          role="alert"
          data-session-section-error={section}
          className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/70 px-4 py-3 text-xs text-mist"
        >
          <span>{t("sd.section.error", { label })}</span>
          <button
            type="button"
            onClick={reset}
            className="min-h-[44px] shrink-0 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition active:scale-[0.97] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-core focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t("sd.retry")}
          </button>
        </div>
      )}
    >
      {children}
    </ReportingErrorBoundary>
  );
}

function SessionDetailRouteError({ error, reset }: { error: unknown; reset: () => void }) {
  const { t } = useI18n();
  return (
    <RouteErrorFallback
      source="route:sessions.$sessionId"
      error={error as Error}
      reset={reset}
      title={t("sd.err.loadTitle")}
      description={t("sd.err.loadBody")}
      primary={{ kind: "retry", label: t("sd.retry") }}
      secondary={{ kind: "link", to: "/sessions", label: t("sd.backToSessions") }}
    />
  );
}

function SessionDetailNotFound() {
  const { t } = useI18n();
  return (
    <RouteErrorFallback
      source="route:sessions.$sessionId:notfound"
      error={new Error("session not found")}
      reset={() => {}}
      title={t("sd.err.notFoundTitle")}
      description={t("sd.err.notFoundBody")}
      primary={{ kind: "link", to: "/sessions", label: t("sd.section.browse") }}
    />
  );
}

/**
 * Cancellation probe. Returns a boolean for a UUID, never row data: `true`
 * only when the row exists and its status is `cancelled`, `null` when the
 * read failed (inconclusive — never treat a failed probe as cancelled).
 *
 * A cancelled session is hidden from non-hosts by RLS (can_view_session is
 * false once status = 'cancelled' for anyone but the host and active
 * participants), so the caller-scoped detail read answers NOT_FOUND and the
 * page could not tell an expected cancellation from a broken load. This
 * answers that one question up front, so the page renders the "session isn't
 * here" state directly instead of a temporary-problem card (24 Dec E2E).
 */
const sessionIsCancelled = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().regex(UUID_RE) }).strict().parse(d))
  .handler(async ({ data }): Promise<boolean | null> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row, error } = await supabaseAdmin
        .from("sessions")
        .select("status")
        .eq("id", data.id)
        .maybeSingle();
      if (error) return null;
      return row?.status === "cancelled";
    } catch {
      return null;
    }
  });

/** What the loader resolves for a public session: the public preview or null. */
type LoaderPreview =
  | {
      found: true;
      title: string;
      sportName: string | null;
      venueName: string | null;
      startAt: string;
      hostName: string;
      capacity: number;
      feeCents: number;
      currency: string;
      minSkill: string | null;
    }
  | { found: false };

export const Route = createFileRoute("/sessions/$sessionId")({
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ invite: z.string().min(8).max(120).optional() }).parse(s),
  beforeLoad: async ({ params, search }) => {
    // Spec036 R216: the plural /sessions/<premium-slug> is a legacy/share
    // alias for the public /session/<premium-slug> landing. UUIDs retain the
    // authenticated session authority and payment/onboarding gates.
    if (!UUID_RE.test(params.sessionId)) {
      if (sessionAliasKind(params.sessionId) !== "premium_slug") throw notFound();
      throw redirect({
        to: "/session/$slug",
        params: { slug: params.sessionId },
        search: (search as { invite?: string } | undefined)?.invite
          ? { invite: (search as { invite: string }).invite }
          : {},
        replace: true,
      });
    }
    if (typeof window === "undefined") return;
    // Public sessions are open to guests on client-side navigation too:
    // tapping a card on /sessions must land on the public preview, not
    // /login. Only private/club sessions keep the auth gate.
    const signedIn = Boolean(
      authBoot.getState().user || authBoot.hasOptimisticUser(),
    );
    if (!signedIn) {
      const isPublic = await sessionIsPublic({
        data: { id: params.sessionId },
      }).catch(() => null);
      // Only a definitive "not public" keeps the login wall; a failed
      // probe lets the page render its own state (reads stay RLS-gated).
      if (isPublic !== false) return;
    }
    // T084 — the post-sign-in return target must carry the invite token,
    // otherwise an invited player signs in and lands on a session they are
    // no longer allowed to open.
    await requireAuthClient({
      from: sessionSignInRedirect({
        sessionId: params.sessionId,
        invite: (search as { invite?: string } | undefined)?.invite ?? null,
      }),
    });
  },
  loaderDeps: ({ search }) => ({ hasPendingInvite: Boolean(search.invite?.trim()) }),
  loader: async ({ params, deps }) => {
    // D-340: an id with no session row answers HTTP 404. Only a definitive
    // miss 404s; a slow or failed probe (null) keeps the shell so a degraded
    // database never 404s a live session.
    // 2026-12-26: race all four reads under ONE 2.5s budget. Running the
    // preview after the probes meant a slow database cost 5s + 5s before the
    // shell rendered; one budget keeps the worst case at 2.5s and the client
    // query takes over.
    const [exists, isPublic, cancelled, previewRes] = await Promise.all([
      withDeadline(
        sessionIdExists({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId exists",
      ),
      withDeadline(
        sessionIsPublic({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId public",
      ),
      withDeadline(
        sessionIsCancelled({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId cancelled",
      ),
      withDeadline(
        previewSessionById({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId preview",
      ),
    ]);
    if (shouldReturnSessionNotFound(exists, deps.hasPendingInvite)) throw notFound();
    // 2026-12-17: a public session rendered nothing server-side, so a crawler and
    // a link preview saw only chrome. Read the same public preview /join and
    // /session/<slug> use, bounded by the SSR deadline; a null keeps the shell.
    // previewSessionById only answers for a public session (visibility=public
    // is filtered server-side), so a private id yields null here.
    const preview = isPublic === true && previewRes && previewRes.found ? previewRes : null;
    return { noindex: isPublic !== true, preview, cancelled: cancelled === true };
  },
  head: ({ params, loaderData }) => {
    // Self-referencing canonical (D-339): the private session detail had none,
    // so the URL was ambiguous to crawlers. The public, indexable surface is
    // /session/<slug>; this authenticated view is a noindex app surface.
    const canonical = `${APP_ORIGIN}/sessions/${params.sessionId}`;
    const preview =
      loaderData?.preview && loaderData.preview.found ? loaderData.preview : null;
    const ogDescription = preview
      ? preview.description?.trim()
        || [preview.sportName, preview.venueName].filter(Boolean).join(" at ")
        || `A session hosted by ${preview.hostName}`
      : "";
    return {
      meta: [
        { title: preview ? `${preview.title} — ILWIR` : "Session — ILWIR" },
        { name: "robots", content: loaderData?.noindex ? "noindex, nofollow" : "noindex,follow" },
        { property: "og:url", content: canonical },
        ...(preview
          ? [
              { property: "og:title", content: preview.title },
              { property: "og:description", content: ogDescription },
              { property: "og:image", content: `${APP_ORIGIN}/og-default.jpg` },
            ]
          : []),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: SessionDetailPage,
  errorComponent: SessionDetailRouteError,
  notFoundComponent: SessionDetailNotFound,
});

export function SessionDetailPage() {
  return (
    <ReportingErrorBoundary
      source="session-detail"
      fallback={({ error, reset }) => {
        // Log real error for debugging; NEVER show raw error.message to user.
        console.error("[session-detail] boundary caught", error);
        const f = friendlyError(error, "load this session");
        return (
          <SessionDetailRecovery
            kind={f.kind === "not_found" ? "NOT_FOUND" : "RETRYABLE_ERROR"}
            onRetry={f.kind === "not_found" ? undefined : reset}
          />
        );
      }}
    >
      <SessionDetailPageInner />
    </ReportingErrorBoundary>
  );
}

function SessionDetailPageInner() {
  const { sessionId } = Route.useParams();
  const { invite } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  // T084 — real auth state. `getSessionDetail` has a closed error set that
  // never includes UNAUTHORIZED (T080), so "you need to sign in" can only
  // be told truthfully by the auth layer itself.
  const { user: authUser, authConfirmed } = useAuth();
  // 2026-12-17: the public preview the loader resolved for a public session, so
  // the server-rendered HTML carries the card instead of only chrome.
  const loaderPreview = (Route.useLoaderData() as
    | { preview?: LoaderPreview | null; cancelled?: boolean }
    | undefined)?.preview ?? null;
  // 24 Dec: the loader's cancellation probe. A cancelled session is an
  // expected state that RLS hides from non-hosts, so the detail read answers
  // NOT_FOUND (or can fail transiently); the page must show the "session isn't
  // here" card for it, never the temporary-problem card.
  const loaderCancelled =
    (Route.useLoaderData() as { cancelled?: boolean } | undefined)?.cancelled === true;
  // Spec 015 T062 — localised copy for the join_session refusal codes.
  const { t, locale } = useI18n();
  const signInRedirect = sessionSignInRedirect({ sessionId, invite: invite ?? null });
  const [showDua, setShowDua] = useState(false);
  // Spec 017 FR-017-60: PHONE_REQUIRED opens an inline add-number sheet.
  const [showPhoneSheet, setShowPhoneSheet] = useState(false);
  const [showCategorySheet, setShowCategorySheet] = useState(false);
  const [paymentChoiceOpen, setPaymentChoiceOpen] = useState(false);
  const [acting, setActing] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [seriesInfo, setSeriesInfo] = useState<{
    inSeries: boolean;
    scheduledCount: number;
    otherCount: number;
  } | null>(null);
  const [hostOpsNavigating, setHostOpsNavigating] = useState(false);
  const [hostOpsError, setHostOpsError] = useState<string | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  // Set when the sheet is opened to fix one named problem, so the host lands
  // on that control instead of the root menu.
  const [manageFocus, setManageFocus] = useState<"access" | undefined>(undefined);
  const [joinedScene, setJoinedScene] = useState<"joined-free" | "waitlist" | null>(null);
  const [paymentHighlight, setPaymentHighlight] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [justLeft, setJustLeft] = useState(false);
  // 023 T14: lineup pick sheet and "You're in" sheet. Used only when the lineup is enabled.
  const [pickOpen, setPickOpen] = useState(false);
  const [pickMode, setPickMode] = useState<"join" | "claim">("join");
  const [pickInitial, setPickInitial] = useState<PickSpot | null>(null);
  // F42: the sheet's pick lives here, not in the sheet, so closing it never
  // clears the chosen spot and reopening lands on the same team tab.
  const [joinPickDraft, setJoinPickDraft] = useState<{ pick: PickSpot | null; teamIndex: number } | null>(null);
  const [pendingJoinPick, setPendingJoinPick] = useState<PickSpot | null>(null);
  const pendingProfileJoinPickRef = useRef<PickSpot | null>(null);
  const pendingSplitHalvesChoiceRef = useRef<number | null>(null);
  const profileJoinResumeBusyRef = useRef(false);
  const [youreIn, setYoureIn] = useState<PickSpotDone | null>(null);
  const lastJoinOkRef = useRef(false);
  const lastJoinStatusRef = useRef<"joined" | "waitlist" | null>(null);
  const lastJoinOutcomeRef = useRef<"joined" | "waitlist" | "refused" | "unknown" | "phone_required" | "category_required" | null>(null);
  const paymentSectionRef = useRef<HTMLElement | null>(null);

  const redeem = useServerFn(redeemSessionInvite);
  useEffect(() => {
    if (!invite) return;
    let cancel = false;
    (async () => {
      try {
        await redeem({ data: { token: invite } });
        if (!cancel) {
          toast.success(t("sd.toast.inviteAccepted"));
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
        }
      } catch (e: any) {
        console.error("[session-detail] redeem invite failed", e);
        if (!cancel) {
          const kind = friendlyError(e).kind;
          toast.error(t(`sd.err.${kind}.title`), { description: t(`sd.err.${kind}.desc`) });
        }
      }
    })();
    return () => {
      cancel = true;
    };
  }, [invite, redeem, qc, sessionId]);

  const fetchDetail = useServerFn(getSessionDetail);
  const join = useServerFn(joinSession);
  const leave = useServerFn(leaveSession);
  const cancelFn = useServerFn(cancelSession);
  const seriesInfoFn = useServerFn(getSessionSeriesInfo);
  const cancelSeriesFn = useServerFn(cancelSessionSeries);
  const markCelebrationSeen = useServerFn(markSessionValidationCelebrationSeen);

  useEffect(() => setMounted(true), []);

  const sessionQueryKey = ["session", sessionId, authUser?.id ?? null] as const;
  const {
    data: rawData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: sessionQueryKey,
    staleTime: 15_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev: any) => prev,
    // D5-F3: a read in flight when the signed-in account changed is a
    // discarded fetch, not a fault. authBoot notifies before React re-renders
    // with the new actor-scoped key, so the previous key's rejection was
    // observed for one render and ejected the player into a recovery screen
    // that then vanished. Keep this query key's cached data, or return null
    // when it has none; query functions must never resolve to undefined.
    queryFn: async () => {
      try {
        return (await readForSessionActor(authUser?.id ?? null, () =>
          fetchDetail({ data: { id: sessionId } }),
        )) ?? { session: null, participants: [], host: null, error: "SERVICE_FAILED" };
      } catch (err) {
        if (isActorChangedError(err)) {
          return actorChangedQueryResult(
            qc.getQueryData<Awaited<ReturnType<typeof fetchDetail>>>(sessionQueryKey),
          );
        }
        throw err;
      }
    },
    // Resilience: a transient refetch (e.g. right after a lock/venue edit,
    // during a token refresh, or a momentary network blip) must NOT eject
    // the host from the sheet with "Session not found". Retry transient
    // failures automatically and keep the previous good snapshot on screen
    // while the retry runs.
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
    refetchOnWindowFocus: false,
  });
  // Preserve the last-known-good session across refetches. If a background
  // refetch returns { session: null, error: "NOT_FOUND"|"QUERY_FAILED" }
  // (host token race, RLS blip after mutation, etc.), keep showing the
  // previous session rather than blanking the page. Only a genuine miss —
  // no prior data AND a real not-found — surfaces the unavailable view.
  const lastGoodRef = useRef<any>(null);
  const lastGoodAtRef = useRef<number>(0);
  const missStreakRef = useRef<number>(0);
  const detailScope = `${sessionId}:${authUser?.id ?? "guest"}`;
  const lastGoodScope = useRef(detailScope);
  if (lastGoodScope.current !== detailScope) {
    lastGoodScope.current = detailScope;
    lastGoodRef.current = null;
    lastGoodAtRef.current = 0;
    missStreakRef.current = 0;
  }
  if (rawData && (rawData as any).session) {
    lastGoodRef.current = rawData;
    lastGoodAtRef.current = Date.now();
    missStreakRef.current = 0;
  } else if (rawData && !(rawData as any).session) {
    missStreakRef.current += 1;
  }
  // Serving stale = we have last-good, but the freshest payload came back null.
  const servingStale = !!lastGoodRef.current && !!rawData && !(rawData as any).session;
  // (Stable-404 logic now lives in classifySessionDetail via missStreak + the
  // settle deadline; see session-detail-state.ts.)
  const data = rawData && (rawData as any).session ? rawData : (lastGoodRef.current ?? rawData);

  const { data: me } = useQuery({
    queryKey: ["me", authUser?.id ?? null],
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const __uid = authUser?.id;
      return __uid ? ({ id: __uid } as any) : null;
    },
  });

  const sBase = data?.session as any | undefined;
  const hostProfile = (data as any)?.host ?? null;
  const s = sBase
    ? {
        ...sBase,
        host: hostProfile
          ? {
              display_name: hostProfile.display_name ?? null,
              username: hostProfile.username ?? null,
            }
          : (sBase.host ?? null),
      }
    : undefined;
  // Split-Halves is read separately so the old session-detail projection
  // and its existing queries remain unchanged for every legacy session.
  const { data: splitConfigRow, isPending: splitConfigLoading, isError: splitConfigError } = useQuery({
    queryKey: ["session-split-config", sessionId],
    enabled: SPLIT_HALVES_RELEASE_ENABLED && !!s,
    queryFn: async () => {
      const { data: config, error } = await (supabase as any)
        .from("session_split_halves").select("halves_count, segment_minutes_note, tiers_cents")
        .eq("session_id", sessionId).maybeSingle();
      if (error) throw error;
      return config as { halves_count: number; segment_minutes_note: number | null;
        tiers_cents: Record<string, number> } | null;
    },
  });
  const splitConfig = splitConfigRow
    ? splitHalvesConfigSchema.parse({
        enabled: true, halves_count: splitConfigRow.halves_count,
        segment_minutes_note: splitConfigRow.segment_minutes_note,
        currency: "MYR",
        tiers: Object.entries(splitConfigRow.tiers_cents).map(([n, price_cents]) =>
          ({ halves: Number(n), price_cents })),
      })
    : null;
  const { data: mySplitBooking } = useQuery({
    queryKey: ["session-split-booking", sessionId, authUser?.id ?? null],
    enabled: SPLIT_HALVES_RELEASE_ENABLED && !!authUser?.id && !!splitConfig,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data: booking, error } = await (supabase as any)
        .from("session_split_halves_bookings")
        .select("halves_selected, amount_cents_snapshot")
        .eq("session_id", sessionId).eq("user_id", authUser!.id).maybeSingle();
      if (error) throw error;
      return booking as { halves_selected: number; amount_cents_snapshot: number } | null;
    },
  });
  const { data: rosterPackages = {} } = useSessionSplitHalvesBadges(
    sessionId,
    authUser?.id ?? null,
    splitConfig?.halves_count,
  );
  const splitPayFeeLabel = splitConfig && mySplitBooking
    ? `MYR ${(mySplitBooking.amount_cents_snapshot / 100).toFixed(2)}`
    : null;
  const splitPackageLabel = splitConfig && mySplitBooking
    ? splitHalvesTierLabel(mySplitBooking.halves_selected, splitConfig.halves_count)
    : null;
  const splitPaymentReady = !SPLIT_HALVES_RELEASE_ENABLED ||
    (!splitConfigLoading && !splitConfigError && (!splitConfig || !!mySplitBooking));

  useSessionDocumentTitle(s?.title, "Session");

  // Prayer and mosque context belongs to this viewer and these session inputs.
  // Remount the existing consumers when a host edits the venue or timing.
  const prayerContextKey = [
    sessionId,
    authUser?.id ?? "guest",
    s?.lat ?? "none",
    s?.lng ?? "none",
    s?.start_at ?? "none",
    s?.end_at ?? "none",
  ].join(":");
  useVenueBadgeFallbackHint(s ? [s] : null);
  const participants = ((data as any)?.participants ?? []) as any[];
  // Aggregate truth is independent of roster visibility and truncation.
  const joinedCount: number | null = typeof sBase?.joined_count === "number" ? sBase.joined_count : null;
  const isHost = !!s && me?.id === s.host_id;
  // T142/T143 — review state for this viewer. The page decides what to render
  // from one server read, so the form, the prompt and the host's collect card
  // can never disagree about who may review.
  const reviewStateFn = useServerFn(getSessionReviewState);
  const submitReviewFn = useServerFn(submitSessionReview);
  const { data: reviewState } = useQuery({
    queryKey: ["session-review-state", sessionId, authUser?.id ?? null],
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    enabled: !!authUser?.id && !!s,
    queryFn: async () => {
      try {
        return await reviewStateFn({ data: { session_id: sessionId } });
      } catch {
        // A failed read must not show a form the database may refuse; the
        // component renders nothing when it has no state.
        return null;
      }
    },
  });
  const [, setReviewClockTick] = useState(0);
  useEffect(() => {
    const endMs = sBase?.end_at ? Date.parse(sBase.end_at) : Number.NaN;
    if (!Number.isFinite(endMs)) return;
    const closeMs = endMs + REVIEW_WINDOW_MS + 1; // close is inclusive
    const phase = (now: number) => now < endMs ? 0 : now < closeMs ? 1 : 2;
    let currentPhase = phase(Date.now());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      if (timer) clearTimeout(timer);
      const now = Date.now();
      const nextPhase = phase(now);
      if (nextPhase !== currentPhase) {
        currentPhase = nextPhase;
        setReviewClockTick((tick) => tick + 1);
        if (authUser?.id) void qc.invalidateQueries({ queryKey: ["session-review-state", sessionId, authUser.id] });
      }
      const next = now < endMs ? endMs : now < closeMs ? closeMs : null;
      if (next !== null) timer = setTimeout(update, Math.min(next - now, 2147483647));
    };
    update();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [sBase?.end_at, sessionId, authUser?.id, qc]);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const submitReview = async (draft: {
    sessionId: string;
    stars: number;
    tags: string[];
    reviewText: string;
    consentPublic: boolean;
    photoFiles?: File[];
  }): Promise<SessionReviewSubmitResult> => {
    setReviewError(null);
    try {
      await submitReviewFn({
        data: {
          session_id: draft.sessionId,
          stars: draft.stars,
          tags: draft.tags,
          review_text: draft.reviewText,
          consent_public: draft.consentPublic,
        },
      });
      qc.invalidateQueries({ queryKey: ["session-review-state", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-public-reviews", sessionId] });
    } catch (e: any) {
      const message = String(e?.message ?? "");
      // The RPC raises with stable codes; show the sentence, not the SQL.
      setReviewError(
        /already_reviewed/.test(message)
          ? "You already reviewed this session."
          : /qr_verified_attendance_required/.test(message)
            ? "Only players who checked in with the QR code can review this session."
            : /review_window_closed/.test(message)
              ? "Reviews close 14 days after the session ends."
              : /host_cannot_review_own_session/.test(message)
                ? "You hosted this session, so you cannot review it."
                : "That review could not be saved. Please try again.",
      );
      throw e;
    }
    // The review is saved. Photos are a separate step: a failure here is a warning on the
    // form, never a save failure, and the review insert is not retried.
    if (!draft.photoFiles || draft.photoFiles.length === 0) return { warning: null };
    try {
      await uploadReviewPhotosToGallery({
        sessionId: draft.sessionId,
        sessionTitle: String(s?.title ?? "Session"),
        files: draft.photoFiles,
        consentPublic: draft.consentPublic,
        sport: s?.sports?.name ?? null,
      });
      return { warning: null };
    } catch {
      return { warning: getReviewLocaleCopy("en").photoUploadWarning };
    }
  };
  // Active membership ONLY (conv-B): getSessionDetail returns every row
  // including left/kicked history. A bare user_id match would treat a `left`
  // row as membership after leave→reload — the CTA would stick on "Leave
  // session" (a no-op alreadyLeft loop) and rejoin becomes unreachable.
  // Mirror of isActiveParticipantStatus in attendance.functions.ts, kept local
  // so the server-only module never enters the client bundle.
  const myPart = participants.find(
    (p) =>
      p.user_id === me?.id &&
      (p.status === "joined" || p.status === "attended" || p.status === "waitlist"),
  );
  // A host-moderated removal leaves a `kicked` participant row. Without this,
  // myPart is undefined and the player sees a normal Join CTA that the server
  // then rejects with KICKED — a dead end. Show "Removed by host" instead.
  const removedByHost =
    !isHost &&
    participants.some((p) => p.user_id === me?.id && p.status === "kicked");

  // Position pick — optimistic so the squad pill reacts on the tap, rolled back
  // and surfaced if the write fails. A silent failure here would leave the
  // player believing they are down as a keeper when nobody is.
  const setPosition = useServerFn(setMySessionPosition);
  const [positionBusy, setPositionBusy] = useState(false);
  async function savePosition(pos: "GK" | "DEF" | "MID" | "FWD") {
    if (!me?.id || positionBusy) return;
    setPositionBusy(true);
    const key = ["session", sessionId];
    const prev = qc.getQueryData(key);
    qc.setQueryData(key, (cur: any) =>
      cur
        ? {
            ...cur,
            participants: (cur.participants ?? []).map((p: any) =>
              p.user_id === me.id ? { ...p, position: pos } : p,
            ),
          }
        : cur,
    );
    try {
      await setPosition({ data: { sessionId, position: pos } });
    } catch (e: any) {
      qc.setQueryData(key, prev);
      toast.error(t("sd.toast.positionSaveFailed"), { description: e?.message });
    } finally {
      setPositionBusy(false);
    }
  }
  const isJoinedPlayer =
    !isHost && !!myPart && (myPart.status === "joined" || myPart.status === "attended");
  const [playerShareOpen, setPlayerShareOpen] = useState(false);

  // 023 T14: the lineup decides which block the Participants slot shows. When the lineup is off or
  // missing, the Participants block renders exactly as before (see the participants section).
  const lineupQuery = useSessionLineupQuery(sessionId, authUser?.id ?? null);
  const lineupEnabled = lineupQuery.data?.view?.enabled === true;
  // A failed read is not "the lineup is off". For a sport that has lineups,
  // keep the block mounted so its own error + retry state shows instead of
  // silently falling back to the plain participant list.
  const lineupUnavailable =
    lineupQuery.isError && lineupSportSupported(s?.sports?.name ?? null);
  const showLineupBlock = lineupEnabled || lineupUnavailable;
  const memberLineup = lineupQuery.data?.kind === "member" ? lineupQuery.data.view : null;
  const privateLinksQuery = useQuery({
    queryKey: ["session-private-links", sessionId, authUser?.id ?? null],
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    enabled: youreIn !== null && !!authUser?.id,
    queryFn: async (): Promise<string | null> => {
      const mod = await import("@/lib/lineup/lineup.functions");
      const r: any = await mod.getSessionPrivateLinks({ data: { session_id: sessionId } });
      return r?.ok ? (r.whatsappUrl ?? null) : null;
    },
  });

  // ── Parse ?r=<token> referral param once auth is hydrated; credit the
  // sharer idempotently and strip the param from the URL.
  const recordReferralFn = useServerFn(recordShareReferral);
  const referralHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!me?.id || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("r");
    if (!token || referralHandledRef.current === token) return;
    referralHandledRef.current = token;
    (async () => {
      try {
        const res = await recordReferralFn({ data: { token } });
        trackShareEvent("referral_joined", {
          source: "player",
          sessionId: s?.id,
          ok: Boolean(res?.ok),
          recorded: Boolean((res as { recorded?: boolean })?.recorded),
          self: Boolean((res as { self?: boolean })?.self),
          reason: (res as { reason?: string })?.reason,
        });
      } catch (e) {
        trackShareEvent("referral_joined", {
          source: "player",
          sessionId: s?.id,
          ok: false,
          reason: (e as Error)?.message ?? "error",
        });
      } finally {
        params.delete("r");
        const qs = params.toString();
        const next = window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash;
        window.history.replaceState({}, "", next);
      }
    })();
  }, [me?.id, recordReferralFn]);

  // ───── AI personalized motivational hero label
  const { data: motivationData } = useSessionMotivations(
    s
      ? [
          {
            id: s.id,
            title: s.title,
            sport: s.sports?.name ?? null,
            start_at: s.start_at,
            capacity: s.capacity,
            joined: joinedCount,
            is_host: isHost,
            status: s.status,
          },
        ]
      : [],
  );
  const heroMotivation = s ? motivationData?.labels?.[s.id] : undefined;

  // ───── Realtime: flip QR pass + cards when payment is approved or venue
  // confirmation lands, mirror access-request changes, and patch the session
  // row in place on host edits (see use-session-detail-realtime.ts).
  useSessionDetailRealtime({
    sessionId,
    meId: me?.id ?? null,
    loadedSessionId: s?.id ?? null,
    isHost,
    qc,
  });

  const requestAccessFn = useServerFn(requestSessionAccess);
  const cancelAccessFn = useServerFn(cancelSessionAccessRequest);
  const getMyAccessReqFn = useServerFn(getMySessionAccessRequest);
  const isPrivateAccess = (s as any)?.access === "private";

  const { data: myAccessReq } = useQuery({
    queryKey: ["my-access-request", sessionId, me?.id],
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    queryFn: async () => {
      try {
        const result = await getMyAccessReqFn({ data: { session_id: sessionId } });
        return (result as any)?.error ? null : result;
      } catch {
        return null;
      }
    },
    enabled: !!me?.id && !!s && isPrivateAccess && me?.id !== s.host_id,
  });
  const myReqStatus = (myAccessReq as any)?.status as
    | "pending"
    | "approved"
    | "rejected"
    | "cancelled"
    | undefined;

  const joinInFlightRef = useRef(false);

  // ───── Participant payment state for AwaitingApprovalCard / celebration.
  // Re-fetched whenever the realtime channel above invalidates the session
  // query (we share the cache key so a single invalidation refreshes both).
  const fetchMyPayment = useServerFn(getMyPayment);
  const { data: myPayment } = useQuery<any>({
    queryKey: ["my-payment", sessionId, me?.id],
    staleTime: 15_000,
    gcTime: 5 * 60_000,
    queryFn: () => fetchMyPayment({ data: { session_id: sessionId } }),
    enabled:
      !!me?.id &&
      !!s &&
      !isHost &&
      !!myPart &&
      myPart.status !== "waitlist" &&
      (s?.fee_cents ?? 0) > 0,
    refetchOnWindowFocus: true,
  });

  // ───── Viewer's access state for the join CTA (invite-only / club-only /
  // private squad gating). T085: isLoading/isError are consumed too, so an
  // in-flight or failed probe is never rendered as "Invite required".
  const fetchAccessState = useServerFn(getMySessionAccessState);
  const {
    data: accessState,
    isLoading: accessLoading,
    isError: accessError,
  } = useQuery({
    queryKey: ["session-access-state", sessionId, me?.id],
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    queryFn: () => fetchAccessState({ data: { session_id: sessionId } }),
    enabled: !!me?.id && !!s && !isHost && !myPart,
    refetchOnWindowFocus: false,
    retry: false,
  });

  // Queue position: count of pending payments in this session submitted
  // strictly before mine. Best-effort, fails silently — the card hides the
  // chip when null.
  const { data: queuePosition } = useQuery<number | null>({
    queryKey: ["my-payment-queue-pos", sessionId, myPayment?.id, myPayment?.status],
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    queryFn: async () => {
      if (!myPayment || myPayment.status !== "pending" || !myPayment.created_at) return null;
      const { count } = await supabase
        .from("participant_payments")
        .select("id", { head: true, count: "exact" })
        .eq("session_id", sessionId)
        .in("status", ["pending", "reupload_requested"])
        .lt("created_at", myPayment.created_at);
      return (count ?? 0) + 1;
    },
    enabled: !!myPayment && myPayment.status === "pending",
  });

  // Detect pending → approved transition for the celebration overlay.
  const lastPaymentStatusRef = useRef<string | null>(null);
  const [showApprovalCelebration, setShowApprovalCelebration] = useState(false);
  useEffect(() => {
    const next = (myPayment?.status ?? null) as string | null;
    const prev = lastPaymentStatusRef.current;
    if (prev && prev !== next && next === "approved") {
      setShowApprovalCelebration(true);
    }
    lastPaymentStatusRef.current = next;
  }, [myPayment?.status]);

  // R204: a paid position can be reserved while money is still due or under
  // review. Never auto-open a "You're in / Share WhatsApp" dialog over the
  // DuitNow QR or existing payment-choice modal. The independent Share lineup
  // action remains available lower on this page, without implying approval.
  const paidTick = tickFor({
    sessionIsFree: (s?.fee_cents ?? 0) <= 0,
    participantStatus: myPart?.status ?? null,
    payment: (myPayment as TickPayment | null) ?? null,
  });

  // Mirror payment realtime into the my-payment query so transitions fire.
  useEffect(() => {
    if (!me?.id || !sessionId) return;
    const ch = supabase.channel(`mypay-${sessionId}-${me.id}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "participant_payments",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload: any) => {
        const row = payload.new ?? payload.old;
        if (row?.user_id === me.id) {
          qc.invalidateQueries({ queryKey: ["my-payment", sessionId, me.id] });
          qc.invalidateQueries({ queryKey: ["my-payment-queue-pos", sessionId] });
        }
      },
    );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [me?.id, sessionId, qc]);

  // ── Settled-state model (Spec 012 Phase 8, T081/T082). The detail query's
  // isError/error were previously discarded, so a settled error could still
  // render SessionDetailSkeleton forever. We turn the query result + online +
  // time-since-mount into an exhaustive state; a skeleton is only ever shown
  // for a genuinely transient LOADING.
  const mountedAtRef = useRef<number>(Date.now());
  // Hydration (D-238): SSR has no navigator, so start "online" on both passes
  // and read the real value after mount — an offline client otherwise
  // rendered a different first tree than the server (React #418).
  const [online, setOnline] = useState<boolean>(true);
  const [, setSettleTick] = useState(0);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  useEffect(() => {
    // Backstop re-render so the settle-deadline branch can fire even when the
    // query never changes state again (the indefinite-skeleton case).
    const t = setTimeout(
      () => setSettleTick((n) => n + 1),
      SESSION_DETAIL_SETTLE_DEADLINE_MS + 50,
    );
    return () => clearTimeout(t);
  }, []);

  const handleRetry = () => {
    setRetrying(true);
    void refetch()
      .then((r) => {
        if ((r.data as any)?.session) toast.success(t("sd.toast.sessionLoaded"));
        else
          toast.error(t("sd.toast.sessionLoadFailed"), {
            description: t("sd.toast.tryAgain"),
            action: { label: t("common.retry"), onClick: handleRetry },
          });
      })
      .finally(() => setRetrying(false));
  };

  const detailState = classifySessionDetail({
    isLoading,
    isError,
    error,
    payload: rawData as any,
    hasLastGood: !!lastGoodRef.current,
    missStreak: missStreakRef.current,
    online,
    msSinceMount: Date.now() - mountedAtRef.current,
  });

  // With a session in hand (fresh or last-known-good) we always render the
  // page; the servingStale banner below covers STALE_SERVING. Only the
  // no-session states resolve to a skeleton or an honest recovery screen.
  if (!s) {
    // A public session read server-side, seen by a visitor with no session yet:
    // render the same card /join and /session/<slug> render, so a crawler and a
    // link preview read the title, venue and time rather than an empty shell.
    if (loaderPreview && loaderPreview.found && !authUser) {
      return (
        <PublicSessionPreview
          data={null}
          initialPreview={{
            title: loaderPreview.title,
            sportName: loaderPreview.sportName,
            venueName: loaderPreview.venueName,
            startAt: loaderPreview.startAt,
            hostName: loaderPreview.hostName,
            capacity: loaderPreview.capacity,
            feeCents: loaderPreview.feeCents,
            currency: loaderPreview.currency,
            minSkill: loaderPreview.minSkill,
          }}
          loading={false}
          redirectPath={`/sessions/${sessionId}`}
          kind="session"
        />
      );
    }
    // T084 — auth truth first, but only EXPLICIT anonymity walls. beforeLoad
    // normally redirects a signed-out visitor, but a session that expires
    // while the page is open, or a hydration where the redirect has not run
    // yet, must say "sign in" and carry the deep link + invite instead of
    // showing a generic failure. shouldShowAuthWall holds the skeleton while
    // the auth answer is still unknown (AUTH_LOADING != ANONYMOUS): the old
    // `!authLoading && !authUser` check treated the boot/watchdog timeouts
    // ("gave up waiting") as "anonymous" and flashed the wall at signed-in
    // players on slow restores.
    if (shouldShowAuthWall({ authConfirmed: authConfirmed ?? false, authUser })) {
      return <SessionDetailRecovery kind="AUTH_REQUIRED" signInRedirect={signInRedirect} />;
    }
    // 24 Dec: the loader already knows this session is cancelled. That is an
    // expected state (RLS hides the row from non-hosts, so the detail read
    // answers NOT_FOUND, or can fail transiently for anyone who can't open
    // it). Once the detail read is no longer pending, show the "session isn't
    // here" card directly — never the temporary-problem card with TRY AGAIN.
    // The host of a cancelled session still gets the real page as soon as the
    // detail read resolves with the row (handled above), and a skeleton while
    // it is still loading.
    if (loaderCancelled && detailState.kind !== "LOADING") {
      return <SessionDetailRecovery kind="NOT_FOUND" />;
    }
    switch (detailState.kind) {
      case "LOADING":
        return <SessionDetailSkeleton />;
      case "OFFLINE":
        return (
          <SessionDetailRecovery kind="OFFLINE" onRetry={handleRetry} retrying={retrying} />
        );
      case "NOT_FOUND":
        console.error("[session-detail] not found", { data: rawData });
        return <SessionDetailRecovery kind="NOT_FOUND" />;
      case "AUTH_REQUIRED":
        return (
          <SessionDetailRecovery kind="AUTH_REQUIRED" signInRedirect={signInRedirect} />
        );
      case "PRIVATE_OR_INVITE_REQUIRED":
        return <SessionDetailRecovery kind="PRIVATE_OR_INVITE_REQUIRED" />;
      case "TERMINAL_ERROR":
        console.error("[session-detail] terminal failure", {
          state: detailState.kind,
          errorId: (detailState as any).errorId,
          data: rawData,
        });
        return <SessionDetailRecovery kind="TERMINAL_ERROR" />;
      case "RETRYABLE_ERROR":
      default:
        console.error("[session-detail] unavailable", {
          state: detailState.kind,
          errorId: (detailState as any).errorId,
          data: rawData,
        });
        return (
          <SessionDetailRecovery
            kind="RETRYABLE_ERROR"
            onRetry={handleRetry}
            retrying={retrying}
          />
        );
    }
  }

  async function doJoin(options: { suppressUnknownToast?: boolean; deferProfileSheet?: boolean; deferPaymentChoice?: boolean; halves_selected?: number } = {}) {
    // Evidence first: three candidate causes for the dead join and no record of
    // which path ran. One line here names it next time.
    console.info("[join] doJoin entered", { session_id: sessionId });
    // Reentrance guard: prevents double-fire of join_attempt/join_success when
    // realtime invalidations or rapid taps re-enter doJoin before the first
    // call resolves.
    if (joinInFlightRef.current) {
      lastJoinOutcomeRef.current = "unknown";
      return;
    }
    joinInFlightRef.current = true;
    lastJoinOkRef.current = false;
    lastJoinStatusRef.current = null;
    lastJoinOutcomeRef.current = null;
    setShowDua(false);
    setActing(true);
    const flow = (s.fee_cents ?? 0) > 0 ? "paid" : "free";
    track("join_attempt", {
      session_id: sessionId,
      flow,
      fee_cents: s.fee_cents ?? 0,
      capacity_left: joinedCount === null ? null : Math.max(0, (s.capacity ?? 0) - joinedCount),
      __dedupe_key: `${sessionId}:${flow}`,
      __dedupe_ms: 3000,
    });
    try {
      const chosenHalves = options.halves_selected ?? pendingSplitHalvesChoiceRef.current;
      // A join that never settles leaves the button spinning with no way to
      // tell whether the place was taken. Bound it: a timeout throws into the
      // existing catch, which already turns a throw into the "join unconfirmed,
      // check status" toast, so a hang becomes visible and retryable.
      const r: any = await Promise.race([
        join({ data: chosenHalves == null ? { id: sessionId } : { id: sessionId, halves_selected: chosenHalves } }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("join_unconfirmed_timeout")), JOIN_TIMEOUT_MS),
        ),
      ]);
      if (r?.error) {
        track("join_failed", { session_id: sessionId, flow, error: r.error });
        if (r.error === "UNAUTHORIZED") {
          lastJoinOutcomeRef.current = "refused";
          toast.error(t("sd.toast.signInRequired"), {
            description: t("sd.toast.signInRequiredDesc"),
          });
          // Carry the session AND the invite back. Without this an invited
          // player who tapped Join signed in and returned to a session they
          // could no longer open.
          navigate({
            to: "/login",
            search: { redirect: signInRedirect } as never,
          });
          return;
        }
        // Spec 015 T062 / FR-F04 — the RPC's stable refusal codes carry their
        // own localised copy. Show it and stop; never fall through to the
        // generic friendlyError path with a raw server string.
        const refusalCode: unknown = r.error;
        // Spec 017 FR-017-60: no error for a missing number — capture it
        // inline on this page, then let the player join from the same sheet.
        if (refusalCode === "PHONE_REQUIRED") {
          lastJoinOutcomeRef.current = "phone_required";
          if (!options.deferProfileSheet) setShowPhoneSheet(true);
          return;
        }
        // Same pattern for a missing/mismatched player category: resolve it in
        // a sheet on this page instead of a dead-end toast.
        if (refusalCode === "CATEGORY_RESTRICTED") {
          lastJoinOutcomeRef.current = "category_required";
          if (!options.deferProfileSheet) setShowCategorySheet(true);
          return;
        }
        if (isJoinRefusalCode(refusalCode)) {
          lastJoinOutcomeRef.current = "refused";
          // The localised title already says it; r.message is the same text in
          // English — showing both rendered the refusal twice.
          toast.error(t(JOIN_REFUSAL_I18N_KEY[refusalCode]), { id: `join-refusal-${refusalCode}` });
          return;
        }
        throw new Error(r.message ?? "Could not join session");
      }
      const status: unknown = r?.status;
      if (status !== "joined" && status !== "attended" && status !== "waitlist") {
        lastJoinOutcomeRef.current = "unknown";
        lastJoinOkRef.current = false;
        lastJoinStatusRef.current = null;
        if (!options.suppressUnknownToast) {
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
          toast.error(t("sd.toast.joinUnconfirmed"), {
            description: t("sd.toast.checkStatusRetry"),
          });
        }
        return;
      }
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-split-booking", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-split-halves-badges", sessionId] });
      qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
      lastJoinOkRef.current = true;
      const confirmedStatus = status as "joined" | "attended" | "waitlist";
      const outcome = confirmedStatus === "waitlist" ? "waitlist" : flow;
      lastJoinStatusRef.current = confirmedStatus === "waitlist" ? "waitlist" : "joined";
      lastJoinOutcomeRef.current = confirmedStatus === "waitlist" ? "waitlist" : "joined";
      track("join_success", {
        session_id: sessionId,
        flow,
        outcome,
        __dedupe_key: `${sessionId}:${outcome}`,
        __dedupe_ms: 5000,
      });
      if (confirmedStatus === "waitlist") {
        setJoinedScene("waitlist");
      } else if ((s.fee_cents ?? 0) > 0) {
        // A paid booking is not a paid payment. Present the existing choice
        // after the spot is actually claimed; standalone joins open it now.
        if (!options.deferPaymentChoice) setPaymentChoiceOpen(true);
        setPaymentHighlight(true);
        track("payment_selector_focused", {
          session_id: sessionId,
          __dedupe_key: sessionId,
          __dedupe_ms: 5000,
        });
        requestAnimationFrame(() => {
          paymentSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        });
        setTimeout(() => setPaymentHighlight(false), 2400);
      } else {
        setJoinedScene("joined-free");
      }
    } catch (e: any) {
      if (isApprovalRequiredError(e?.message)) {
        lastJoinOutcomeRef.current = "refused";
        // The host may have toggled the session to Request Approval (or
        // revoked an earlier approval) between render and tap. Pull the
        // latest state so the UI flips to Request access without a refresh.
        qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me?.id] });
        qc.invalidateQueries({ queryKey: ["session", sessionId] });
        toast.message(t("sd.toast.approvalRequired"), {
          description: t("sd.toast.approvalRequiredDesc"),
        });
      } else if (isPrivateAccessError(e?.message)) {
        lastJoinOutcomeRef.current = "refused";
        toast.error(t("sd.toast.inviteRequired"), {
          description: t("sd.toast.inviteRequiredDesc"),
        });
      } else {
        lastJoinOutcomeRef.current = "unknown";
        console.error("[session-detail] join failed", e);
        if (!options.suppressUnknownToast) {
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
          toast.error(t("sd.toast.joinUnconfirmed"), {
            description: t("sd.toast.checkStatusRetry"),
          });
        }
      }
    } finally {
      setActing(false);
      joinInFlightRef.current = false;
    }
  }

  // 023 T14: opens the pick sheet. "join" comes from the Join button (after the Dua step);
  // "claim" comes from a joined player who has no spot yet.
  function openPicker(mode: "join" | "claim", initial: PickSpot | null = null) {
    setPickMode(mode);
    setPickInitial(initial ?? (mode === "join" ? (joinPickDraft?.pick ?? null) : null));
    setPickOpen(true);
  }

  // Paid join from the sheet runs the existing doJoin unchanged. The payment stage opens on this page.
  async function joinPaidFromPicker(halvesSelected?: number): Promise<boolean | "waitlist" | "phone_required" | "category_required"> {
    pendingSplitHalvesChoiceRef.current = halvesSelected ?? null;
    await doJoin({ deferProfileSheet: true, deferPaymentChoice: true, halves_selected: halvesSelected });
    if (lastJoinOutcomeRef.current === "phone_required" || lastJoinOutcomeRef.current === "category_required") return lastJoinOutcomeRef.current;
    if (lastJoinOkRef.current && lastJoinStatusRef.current === "waitlist") return "waitlist";
    return lastJoinOkRef.current;
  }

  function requestProfileForSpot(
    requirement: "phone" | "category",
    spot: PickSpot,
    halvesSelected?: number,
  ) {
    pendingProfileJoinPickRef.current = spot;
    pendingSplitHalvesChoiceRef.current = halvesSelected ?? null;
    setPickOpen(false);
    setShowPhoneSheet(requirement === "phone");
    setShowCategorySheet(requirement === "category");
  }

  // A new player must never lose a previously confirmed position when the
  // backend asks for phone/category. Retry the same join intent after save.
  // Free: one atomic join+claim RPC. Paid: join once, then claim before payment.
  async function resumeJoinAfterProfile() {
    setShowPhoneSheet(false);
    setShowCategorySheet(false);
    const selected = pendingProfileJoinPickRef.current;
    if (!selected) {
      await doJoin();
      return;
    }
    if (profileJoinResumeBusyRef.current) return;
    profileJoinResumeBusyRef.current = true;
    const data = {
      session_id: sessionId,
      team_index: selected.teamIndex,
      slot: selected.slot,
    };
    try {
      const { claimLineupSpot, joinAndClaimLineupSpot, joinAndClaimSplitLineupSpot } =
        await import("@/lib/lineup/lineup.functions");
      if ((s.fee_cents ?? 0) > 0) {
        await doJoin({ deferProfileSheet: true, deferPaymentChoice: true });
        if (lastJoinOutcomeRef.current === "phone_required") {
          setShowPhoneSheet(true);
          return;
        }
        if (lastJoinOutcomeRef.current === "category_required") {
          setShowCategorySheet(true);
          return;
        }
        if (lastJoinStatusRef.current === "waitlist") {
          pendingProfileJoinPickRef.current = null;
          return;
        }
        if (!lastJoinOkRef.current || lastJoinStatusRef.current !== "joined") {
          pendingProfileJoinPickRef.current = null;
          void qc.invalidateQueries({ queryKey: ["session", sessionId] });
          return;
        }
        const claimed = await claimLineupSpot({ data });
        pendingProfileJoinPickRef.current = null;
        if (claimed.ok) {
          await onPickerDone({ ...selected, mode: "join", free: false });
        } else {
          // Booking may already exist. Never retry joining merely to grab a
          // seat; allow only a claim-mode pick and show the real failure.
          openPicker("claim", claimed.code === "SLOT_TAKEN" ? null : selected);
          toast.message(t("sd.toast.positionNotHeld"), {
            description: t("sd.toast.positionNotHeldDesc"),
          });
        }
        return;
      }

      // Split-Halves sessions only accept joins that carry the chosen halves.
      const splitHalves = pendingSplitHalvesChoiceRef.current;
      const claimed =
        splitHalves != null
          ? await joinAndClaimSplitLineupSpot({ data: { ...data, halves_selected: splitHalves } })
          : await joinAndClaimLineupSpot({ data });
      if (!claimed.ok) {
        if (claimed.code === "PHONE_REQUIRED") {
          setShowPhoneSheet(true);
          return;
        }
        if (claimed.code === "CATEGORY_RESTRICTED") {
          setShowCategorySheet(true);
          return;
        }
        pendingProfileJoinPickRef.current = null;
        if (claimed.code === "SLOT_TAKEN" || claimed.code === "NO_FREE_SPOT") {
          openPicker("join");
          toast.message(t("sd.toast.positionUnavailable"), {
            description: t("sd.toast.positionUnavailableDesc"),
          });
        } else {
          toast.error(claimed.message ?? t("sd.toast.joinUnconfirmed"));
          void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        }
        return;
      }
      if (claimed.status === "waitlist") {
        pendingProfileJoinPickRef.current = null;
        setJoinedScene("waitlist");
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        return;
      }
      if (claimed.status !== "joined" && claimed.status !== "attended") {
        pendingProfileJoinPickRef.current = null;
        toast.error(t("sd.toast.joinUnconfirmed"), {
          description: t("sd.toast.checkStatusRetry"),
        });
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        return;
      }
      pendingProfileJoinPickRef.current = null;
      await onPickerDone({ ...selected, mode: "join", free: true });
    } catch (error) {
      pendingProfileJoinPickRef.current = null;
      console.error("[session-detail] profile join resume failed", error);
      toast.error(t("sd.toast.joinUnconfirmed"), {
        description: t("sd.toast.checkStatusRetry"),
      });
      void qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } finally {
      profileJoinResumeBusyRef.current = false;
    }
  }

  async function joinWaitlistFromPicker(halvesSelected?: number): Promise<void> {
    pendingSplitHalvesChoiceRef.current = halvesSelected ?? null;
    await doJoin({ suppressUnknownToast: true, halves_selected: halvesSelected });
    if (lastJoinOutcomeRef.current === "unknown" || lastJoinOutcomeRef.current === null) {
      throw new Error("WAITLIST_OUTCOME_UNCONFIRMED");
    }
  }

  async function onPickerDone(result: PickSpotDone) {
    setPickOpen(false);
    setJoinPickDraft(null);
    await qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
    qc.invalidateQueries({ queryKey: ["session", sessionId] });
    if (result.free) {
      // Only free confirmed joins get the automatic "You're in" share dialog.
      setYoureIn(result);
    } else if (result.mode === "claim" &&
      (myPayment?.status === "approved" ||
        myPayment?.status === "pending" ||
        myPayment?.status === "reupload_requested" ||
        myPayment?.status === "refund_requested")) {
      // A position claim is not a new payment. Keep the real paid/review
      // status on the page instead of stacking a success or payment dialog.
      toast.message(myPayment.status === "approved"
        ? t("sd.toast.positionSavedPaid")
        : t("sd.toast.positionSavedPending"), {
        description: myPayment.status === "approved"
          ? t("sd.toast.positionSavedPaidDesc")
          : t("sd.toast.positionSavedPendingDesc"),
      });
      requestAnimationFrame(() => paymentSectionRef.current?.scrollIntoView({
        behavior: "smooth", block: "center",
      }));
    } else {
      // New paid joins and claim-only players without a payment choice go to
      // the real QR / receipt / pay-at-venue options — never a share overlay.
      setPaymentChoiceOpen(true);
    }
  }

  // Plain text for the lineup list (host share and "You're in"). Null when the lineup is off.
  const standardLineupText =
    lineupEnabled && memberLineup && s
      ? buildLineupShareText({
          view: memberLineup,
          title: String(s.title ?? "Session"),
          startAt: s.start_at ?? null,
          venue: s.venue_name ?? null,
          hostName: (s as any).host?.display_name ?? null,
          joinPath: (s as any).slug ? `/join/${(s as any).slug}` : `/sessions/${sessionId}`,
          origin: APP_ORIGIN,
          subLabel: t("sessions.lineup.sub"),
          halvesBadges: splitConfig ? rosterPackages : undefined,
        })
      : null;
  const lineupText = standardLineupText === null
    ? null
    : withSplitHalvesWhatsAppDetails(standardLineupText, splitConfig, rosterPackages);
  const youreInTick =
    youreIn === null
      ? null
      : youreIn.free
        ? (memberLineup?.spots.find((spot) => spot.userId === authUser?.id)?.tick ??
          tickFor({
            sessionIsFree: (s?.fee_cents ?? 0) <= 0,
            participantStatus: "joined",
            payment: null,
          }))
        : paidTick;

  async function doRequestAccess() {
    setActing(true);
    try {
      await requestAccessFn({ data: { session_id: sessionId } });
      toast.success(t("sd.toast.requestSent"), {
        description: t("sd.toast.requestSentDesc"),
      });
      qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me?.id] });
    } catch (e: any) {
      console.error("[session-detail] request access failed", e);
      const kind = friendlyError(e).kind;
      toast.error(t(`sd.err.${kind}.title`), { description: t(`sd.err.${kind}.desc`) });
    } finally {
      setActing(false);
    }
  }

  async function doCancelRequest() {
    setActing(true);
    // Optimistic: flip status to "cancelled" instantly so the CTA
    // re-renders to "Request again" without waiting for the round-trip.
    const prev = qc.getQueryData<any>(["my-access-request", sessionId, me?.id]);
    qc.setQueryData(["my-access-request", sessionId, me?.id], (cur: any) =>
      cur ? { ...cur, status: "cancelled", decided_at: new Date().toISOString() } : cur,
    );
    try {
      await cancelAccessFn({ data: { session_id: sessionId } });
      toast.success(t("sd.toast.requestWithdrawn"));
      qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me?.id] });
      qc.invalidateQueries({ queryKey: ["my-access-requests"] });
    } catch (e: any) {
      console.error("[session-detail] cancel access request failed", e);
      // Rollback on failure.
      if (prev !== undefined) {
        qc.setQueryData(["my-access-request", sessionId, me?.id], prev);
      }
      const kind = friendlyError(e).kind;
      toast.error(t(`sd.err.${kind}.title`), { description: t(`sd.err.${kind}.desc`) });
    } finally {
      setActing(false);
    }
  }

  async function doLeave() {
    setActing(true);
    const prev = qc.getQueryData<any>(sessionQueryKey);
    if (prev && me?.id) {
      qc.setQueryData(sessionQueryKey, {
        ...prev,
        participants: (prev.participants ?? []).filter((p: any) => p.user_id !== me.id),
      });
    }
    try {
      const result = (await leave({ data: { id: sessionId } })) as {
        ok?: boolean;
        notFound?: boolean;
        kicked?: boolean;
        attended?: boolean;
        error?: string;
      };
      if (result?.kicked || result?.error === "KICKED") {
        if (prev !== undefined) qc.setQueryData(sessionQueryKey, prev);
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        void qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
        toast.error(t("sd.toast.removed"), {
          description: t("sd.toast.removedDesc"),
        });
        return;
      }
      if (result?.attended || result?.error === "ATTENDED") {
        if (prev !== undefined) qc.setQueryData(sessionQueryKey, prev);
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        void qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
        toast.error(t("sd.toast.attendanceRecorded"), {
          description: t("sd.toast.attendanceRecordedDesc"),
        });
        return;
      }
      if (result?.ok !== true || result?.notFound === true) {
        if (prev !== undefined) qc.setQueryData(sessionQueryKey, prev);
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        void qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
        toast.error(t("sd.toast.leaveUnconfirmed"), {
          description: t("sd.toast.checkStatusRetry"),
        });
        return;
      }
      toast.success(t("sd.toast.left"));
      setPaymentChoiceOpen(false);
      setPaymentHighlight(false);
      setShowApprovalCelebration(false);
      setYoureIn(null);
      setJustLeft(true);
      // Leaving clears only browser cache; server payment history and receipt
      // audit remain untouched. A fresh join must offer the payment choice.
      void qc.removeQueries({ queryKey: ["session-split-booking", sessionId] });
      void qc.removeQueries({ queryKey: ["my-payment", sessionId] });
      void qc.invalidateQueries({ queryKey: ["session-split-halves-badges", sessionId] });
      void qc.invalidateQueries({ queryKey: ["session", sessionId] });
      void qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
    } catch (e: any) {
      console.error("[session-detail] leave failed", e);
      if (prev !== undefined) qc.setQueryData(sessionQueryKey, prev);
      void qc.invalidateQueries({ queryKey: ["session", sessionId] });
      void qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
      const errorMessage = String(e?.message ?? e);
      if (errorMessage.includes("[attendance_preserved]")) {
        toast.error(t("sd.toast.attendanceRecorded"), {
          description: t("sd.toast.attendanceRecordedDesc"),
        });
      } else if (errorMessage.includes("KICKED")) {
        toast.error(t("sd.toast.removed"), {
          description: t("sd.toast.removedDesc"),
        });
      } else {
        toast.error(t("sd.toast.leaveUnconfirmed"), {
          description: t("sd.toast.checkStatusRetry"),
        });
      }
    } finally {
      setActing(false);
    }
  }

  const showSeriesChoices = !!seriesInfo?.inSeries && (seriesInfo?.otherCount ?? 0) > 0;

  async function openCancelConfirm() {
    // A cancelled session cannot be cancelled again — the server refuses it
    // ("This session has been cancelled and can't be edited."). Never open the
    // confirm dialog (and its cancel-series choice) for one. 24 Dec E2E.
    if (s?.status === "cancelled") return;
    setSeriesInfo(null);
    setCancelConfirmOpen(true);
    try {
      const info = await seriesInfoFn({ data: { id: sessionId } });
      setSeriesInfo(info as any);
    } catch (e) {
      console.warn("[session-detail] series info failed", e);
    }
  }

  async function doCancelSeries() {
    setCancelConfirmOpen(false);
    setActing(true);
    try {
      await cancelSeriesFn({ data: { id: sessionId } });
      toast.success(t("sd.toast.cancelled"));
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      await invalidateSessionListCaches(qc);
      navigate({ to: "/sessions" });
    } catch (e: any) {
      console.error("[session-detail] cancel series failed", e);
      const kind = friendlyError(e).kind;
      toast.error(t(`sd.err.${kind}.title`), { description: t(`sd.err.${kind}.desc`) });
    } finally {
      setActing(false);
    }
  }

  async function doCancel() {
    setCancelConfirmOpen(false);
    setActing(true);
    try {
      await cancelFn({ data: { id: sessionId } });
      toast.success(t("sd.toast.cancelled"));
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      await invalidateSessionListCaches(qc);
      navigate({ to: "/sessions" });
    } catch (e: any) {
      console.error("[session-detail] cancel session failed", e);
      const kind = friendlyError(e).kind;
      toast.error(t(`sd.err.${kind}.title`), { description: t(`sd.err.${kind}.desc`) });
    } finally {
      setActing(false);
    }
  }

  function openHostOperations(event: any) {
    if (hostOpsNavigating) {
      event.preventDefault();
      return;
    }

    if (!sessionId || !UUID_RE.test(sessionId)) {
      event.preventDefault();
      const message = t("sd.toast.hostOpsUnavailable");
      setHostOpsError(message);
      toast.error(message);
      return;
    }

    if (!isHost) {
      event.preventDefault();
      const message = t("sd.toast.hostOpsOnlyHost");
      setHostOpsError(message);
      toast.error(message);
      return;
    }

    setHostOpsError(null);
    setHostOpsNavigating(true);
  }

  const start = new Date(s.start_at);
  const end = s.end_at ? new Date(s.end_at) : null;
  // Past = explicitly cancelled/completed, or end time is behind us. Used to
  // disable join/leave/chat surfaces while keeping the detail view readable.
  const isPastSession =
    s.status === "cancelled" ||
    s.status === "completed" ||
    (mounted &&
      (end ? Date.now() > end.getTime() : Date.now() > start.getTime() + 3 * 60 * 60 * 1000));

  // Spec 026 T001/T100: an eligible signed-in player who has not joined may tap
  // an open circle and join through the same sheet. This mirrors the existing
  // join CTA gates; it never opens join mode for guests, hosts, waitlisted or
  // joined players, private-approval sessions, locked sessions, or full sessions.
  const joinAccess = evaluateSessionAccess({
    visibility: (s as any).visibility,
    hostId: s.host_id,
    clubId: (s as any).club_id,
    userId: me?.id ?? null,
    isClubMember: accessState?.isClubMember ?? false,
    hasInvite: accessState?.hasInvite ?? false,
  });
  const joinLock = sessionLockCopy(s as any, me?.id === s.host_id ? "host" : "player");
  const capacity = typeof s.capacity === "number" ? s.capacity : null;
  const sessionIsFull = capacity !== null && joinedCount !== null && joinedCount >= capacity;
  const lineupJoinEligible =
    !!authUser?.id &&
    !isHost &&
    !myPart &&
    !removedByHost &&
    !isPastSession &&
    !accessLoading &&
    !accessError &&
    joinAccess.allowed &&
    !joinLock.isBlocked &&
    (s as any).access !== "private" &&
    !(s as any).joins_locked &&
    (capacity === null || joinedCount === null || joinedCount < capacity) &&
    (!SPLIT_HALVES_RELEASE_ENABLED || (!splitConfigLoading && !splitConfigError));

  function handleLineupPick(teamIndex: number, slot: string) {
    const selected = { teamIndex, slot };
    if (lineupEnabled && lineupJoinEligible) {
      setPendingJoinPick(selected);
      setShowDua(true);
      return;
    }
    if (isJoinedPlayer) openPicker("claim", selected);
  }

  function openJoinIntent() {
    setPendingJoinPick(null);
    setShowDua(true);
  }

  async function confirmJoinIntent() {
    console.info("[join] confirmJoinIntent entered", { session_id: sessionId });
    // R206: public ID-only links are rendered during SSR without a client
    // beforeLoad redirect. After the Dua, verify the actor before either
    // opening a position picker or calling the authoritative join RPC.
    // R205's shared gate waits boundedly for a late authenticated session:
    // auth still loading must NEVER be treated as confirmed anonymous.
    if (!authUser) {
      try {
        await requireAuthClient({ from: signInRedirect });
      } catch {
        setPendingJoinPick(null);
        setShowDua(false);
        navigate({ to: "/login", search: { redirect: signInRedirect } as never });
        return;
      }
    }
    const initial = pendingJoinPick;
    setPendingJoinPick(null);
    setShowDua(false);
    if (lineupEnabled && lineupJoinEligible && memberLineup) {
      openPicker("join", initial);
      return;
    }
    // F42: without a member lineup the picker cannot render, and returning here
    // would make Join a silent no-op. The join RPC takes no position, so the
    // player joins and appears in the unplaced list.
    await doJoin();
  }

  // The review RPC/window requires a persisted end_at; never infer a synthetic review date.
  const reviewEndAt = s.end_at ?? null;
  const reviewEndMs = reviewEndAt ? Date.parse(reviewEndAt) : Number.NaN;
  const reviewCloseAt = Number.isFinite(reviewEndMs)
    ? new Date(reviewEndMs + REVIEW_WINDOW_MS).toISOString()
    : null;
  const reviewLink = `${APP_ORIGIN}${(s as any).slug ? `/session/${encodeURIComponent((s as any).slug)}/review` : `/sessions/${encodeURIComponent(sessionId)}/review`}`;
  const reviewCardKinds = reviewCardsFor({
    now: mounted ? Date.now() : 0,
    isHost,
    membership: reviewState?.viewerMembership ?? null,
    reviewed: !!reviewState?.alreadyReviewed,
    canReview: !!reviewState?.canReview,
    status: s.status,
    startsAt: s.start_at ?? null,
    endsAt: s.end_at ?? null,
    clockReady: mounted,
    reviewUrl: reviewLink,
  });

  return (
    <div
      className="-mb-12 min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+4rem)]"
      data-session-detail-root
      data-session-id={sessionId}
    >
      {servingStale ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-3 z-40 -translate-x-1/2 rounded-full border border-amber-300/40 bg-amber-500/15 px-3 py-1 text-[11px] font-medium text-amber-100 backdrop-blur-md"
        >
          Reconnecting — showing last-known session
        </div>
      ) : null}
      <AdminManageSessionDebug sessionId={sessionId} />
      <JoinConfirmationScene
        open={joinedScene === "joined-free"}
        sessionTitle={s.title}
        onDone={() => setJoinedScene(null)}
      />
      <CompletionScene
        open={joinedScene === "waitlist"}
        tone="gold"
        eyebrow={t("sd.waitlist.eyebrow")}
        title={t("sd.waitlist.title")}
        subtitle={t("sd.waitlist.subtitle")}
        icon={Clock}
        autoCloseMs={2000}
        onDone={() => {
          setJoinedScene(null);
          navigate({ to: "/sessions" });
        }}
      />
      <ApprovalCelebration
        open={showApprovalCelebration}
        onClose={() => setShowApprovalCelebration(false)}
      />
      <Dialog open={paymentChoiceOpen} onOpenChange={setPaymentChoiceOpen}>
        <DialogContent
          data-testid="session-payment-choice"
          className="max-h-[88dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto p-4"
        >
          <DialogHeader>
            <DialogTitle>{t("sd.pay.chooseTitle")}</DialogTitle>
            <DialogDescription>
              {t("sd.pay.bookedNote")} {t("sd.pay.howNote")}
            </DialogDescription>
          </DialogHeader>
          {s.fee_cents > 0 && !splitPaymentReady && (
            <p role="alert" className="rounded-xl border border-gold/40 p-3 text-xs text-gold">{t("sd.pay.verifyNotice")}</p>
          )}
          {s.fee_cents > 0 && splitPaymentReady && (
            <CinematicPaymentStage
              sessionId={sessionId}
              feeLabel={splitConfig ? (splitPayFeeLabel ?? "Amount verifying") : `${(s.fee_cents / 100).toFixed(2)} ${s.currency ?? "MYR"}`}
              splitHalvesPackageLabel={splitPackageLabel}
              paymentQrUrl={splitConfig && !mySplitBooking ? null : (s as any).payment_qr_url ?? null}
              allowPendingRechoice
              onDone={() => setPaymentChoiceOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/sessions" />
        <h1 className="flex-1 truncate font-display text-base font-bold text-pearl flex items-center gap-2 min-w-0">
          <span className="truncate">{s.title}</span>
          {(s as any).is_golden && <GoldenBadge showTooltip />}
          {(s as any).is_validated_session && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
              title={t("sd.validated.requirement")}
              aria-label={t("sd.validated.aria")}
            >
              <BadgeCheck className="h-3 w-3" />
              Validated
            </span>
          )}
        </h1>
        <GoldenStaffToggle
          sessionId={sessionId}
          isGolden={!!(s as any).is_golden}
          goldenSource={(s as any).golden_source ?? null}
          onChanged={() => qc.invalidateQueries({ queryKey: ["session", sessionId] })}
        />
        {isHost && (
          <button
            onClick={() => setShowPrivacy(true)}
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-pearl"
            aria-label={t("sd.privacy.aria")}
          >
            <ShieldCheck className="h-4 w-4" />
          </button>
        )}
      </header>
      <PrivacyManagerSheet
        sessionId={sessionId}
        visibility={(s.visibility ?? "public") as any}
        open={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        onChanged={() => qc.invalidateQueries({ queryKey: ["session", sessionId] })}
      />

      <ChampionCelebration
        when={
          isHost && !!(s as any).is_validated_session && !(s as any).validation_celebration_seen
        }
        storageKey={`session-validated:${sessionId}`}
        title={t("sd.validated.title")}
        subtitle={t("sd.validated.subtitle")}
        onShown={() => {
          void markCelebrationSeen({ data: { session_id: sessionId } })
            .then((res: any) => {
              if (res?.ok && res?.first_time) {
                track("session_validated_first_time", {
                  session_id: sessionId,
                  user_id: (s as any).host_id ?? "",
                  validated_attendance_count: (s as any).validated_attendance_count ?? 1,
                });
              }
            })
            .catch(() => {});
        }}
      />

      {isHost && s.status !== "cancelled" && !(s as any).is_validated_session && (
        <section className="px-5 pt-4">
          <div
            role="note"
            className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-mist"
          >
            <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />
            {isPastSession ? (
              <p className="leading-snug">
                <span className="font-semibold text-pearl">{t("sd.validated.awaitingTitle")}</span>{" "}
                {t("sd.validated.awaitingBody")}
              </p>
            ) : (
              <p className="leading-snug">
                <span className="font-semibold text-pearl">{t("sd.validated.pendingTitle")}</span>{" "}
                {t("sd.validated.pendingBody")}
              </p>
            )}
          </div>
        </section>
      )}

      <SessionSectionBoundary section="arena-strip" label={t("sd.section.arena")}>
        <ArenaLiveStrip sessionId={sessionId} />
      </SessionSectionBoundary>

      {(s as any).is_golden && (
        <GoldenHeroStrip
          goldenSource={(s as any).golden_source ?? null}
          isHost={isHost}
          canScanIn={!!myPart && s.status !== "cancelled" && !isPastSession}
        />
      )}

      <ClubFixtureHeader fixture={(data as any)?.club_fixture ?? null} />

      {/* One tap back to the club this session belongs to. Clubs and sessions
          read as two unrelated features because a session never named its
          club; the row carried club_id all along. */}
      {(s as any).club_id ? <SessionClubChip clubId={String((s as any).club_id)} /> : null}

      {justLeft ? (
        <section className="px-5 pt-4" data-testid="left-session-banner">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
          >
            <span className="font-medium">You left this session</span>
            <button
              type="button"
              onClick={() => navigate({ to: "/sessions" })}
              className="rounded-full border border-amber-300/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-100 hover:bg-amber-500/20"
            >
              Back to sessions
            </button>
          </div>
        </section>
      ) : null}

      <section className="px-5 pt-4">
        <StaffSessionChip sessionId={sessionId} />
        <SessionMvpBanner sessionId={sessionId} currentUserId={me?.id ?? null} />
      </section>

      <section className="px-5 pt-4" data-session-section="hero">
        <div
          className="relative overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-5 shadow-elegant motion-safe:animate-fade-in motion-reduce:animate-none"
          style={{ animationDuration: "420ms" }}
        >
          {/* CHANGE 1: sport-aware accent wash (obsidian → emerald/gold/rose).
              Falls back to the emerald default when the sport is missing or
              unknown so the panel always reads as premium and readable. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{
              background: (() => {
                const raw = (s.sports?.name ?? "").toString().trim().toLowerCase();
                // Explicit fallback: empty / unknown → emerald (brand default).
                let accent = "16,185,129"; // emerald default
                if (raw) {
                  if (raw.includes("football") || raw.includes("futsal") || raw.includes("soccer"))
                    accent = "16,185,129";
                  else if (
                    raw.includes("padel") ||
                    raw.includes("tennis") ||
                    raw.includes("badminton") ||
                    raw.includes("squash")
                  )
                    accent = "251,191,36";
                  else if (
                    raw.includes("basket") ||
                    raw.includes("volley") ||
                    raw.includes("handball")
                  )
                    accent = "244,114,182";
                  // else → fall through to emerald default (unknown sport)
                }
                return `radial-gradient(120% 60% at 100% 0%, rgba(${accent},0.18) 0%, transparent 60%), radial-gradient(80% 50% at 0% 100%, rgba(212,175,55,0.10) 0%, transparent 55%)`;
              })(),
            }}
          />
          <div className="relative">
            <SessionChips
              session={s}
              input={{
                ...toSessionChipInput(s),
                is_completed: s.status === "completed",
              }}
              max={10}
              density="default"
              hideGroups={SPLIT_HALVES_RELEASE_ENABLED && (splitConfigLoading || splitConfigError || !!splitConfig) ? ["payment"] : undefined}
            />
            <SplitHalvesPriceChips config={splitConfig} compact />
            {s.status === "cancelled" && (
              <span className="ml-2 inline-block rounded-full bg-destructive/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-destructive">
                {t("sd.cancelled")}
              </span>
            )}

            <SessionPremiumTitle title={s.title} className="mt-3" />
            {(() => {
              const v = (s.visibility ?? "public") as string;
              const label =
                v === "club"
                  ? t("sd.vis.club")
                  : v === "private"
                    ? t("sd.vis.private")
                    : v === "unlisted"
                      ? t("sd.vis.unlisted")
                      : t("sd.vis.public");
              return (
                <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.18em] text-mist">
                  {label}
                </p>
              );
            })()}
            {heroMotivation && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-gold ring-1 ring-gold/20">
                <SparklesIcon className="h-3 w-3" />
                {(() => {
                  const mi = (SAFE_SESSION_MOTIVATIONS as readonly string[]).indexOf(heroMotivation);
                  return mi >= 0 ? t(`hk.mot.${mi}`) : heroMotivation;
                })()}
              </p>
            )}
            {/* CHANGE 1: Host identity row — AvatarTier ring + VerifiedTick */}
            {hostProfile && (
              <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-border/60 bg-background/30 px-3 py-2">
                <AvatarTier
                  userId={s.host_id ?? null}
                  avatarUrl={(hostProfile as any).avatar_url ?? null}
                  displayName={hostProfile.display_name ?? hostProfile.username ?? null}
                  tier={asDisplayTier((hostProfile as any).display_tier)}
                  size={32}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                    {t("sd.hostedBy")}
                  </p>
                  <p className="flex items-center gap-1 truncate text-sm font-semibold text-pearl">
                    <span className="truncate">
                      {hostProfile.display_name ?? hostProfile.username ?? t("sd.hostFallback")}
                    </span>
                    {(hostProfile as any).is_verified && (
                      <VerifiedTick
                        size="sm"
                        variant={(hostProfile as any).verified_variant === "gold" ? "gold" : "blue"}
                      />
                    )}
                  </p>
                </div>
              </div>
            )}
            {s.description && (
              <p className="mt-3 text-sm leading-relaxed text-mist">{s.description}</p>
            )}

            <KickoffHero startIso={s.start_at} endIso={s.end_at ?? null} />

            <div className="mt-5 space-y-2 text-sm text-pearl">
              <Row icon={<Calendar className="h-4 w-4 text-emerald-core" aria-hidden />}>
                <span className="sr-only">{t("sd.sr.sessionTime")}</span>
                {formatSessionRangeLong(s.start_at, s.end_at ?? null, { locale })}
              </Row>
              <Row icon={<MapPin className="h-4 w-4 text-emerald-core" />}>
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span>{s.venue_name ?? s.venue_address ?? t("sd.venueTbd")}</span>
                  <VenueMeta
                    venue_badge={(s as any).venue_badge}
                    venue_social={undefined}
                    sessionId={s.id}
                    venueId={(s as any).venue_id ?? undefined}
                    bucket="session_detail"
                    showSocial={false}
                    fallback="none"
                  />
                </span>
              </Row>
              <div className="pl-6">
                <VenueMeta
                  venue_badge={undefined}
                  venue_social={(s as any).venue_social}
                  sessionId={s.id}
                  venueId={(s as any).venue_id ?? undefined}
                  bucket="session_detail"
                  showBadge={false}
                  size="md"
                  fallback="placeholder"
                />
                {(() => {
                  const count = Number((s as any).venue_social?.session_count ?? 0);
                  const venueSlug = (s as any).venue_slug as string | undefined;
                  if (count <= 0) return null;
                  const txt = t("sd.trust.hostedHere", { count });
                  return (
                    <p
                      className="mt-1 text-[11px] text-mist"
                      data-testid="session-detail-trust-line"
                    >
                      {venueSlug ? (
                        <Link
                          to="/venues/$slug"
                          params={{ slug: venueSlug }}
                          className="text-emerald-glow hover:underline"
                          onClick={() =>
                            trackVenueTrustLineClick({
                              surface: "session_detail",
                              session_id: s.id,
                              venue_id: (s as any).venue_id ?? undefined,
                              venue_slug: venueSlug,
                              session_count: count,
                            })
                          }
                        >
                          {txt} →
                        </Link>
                      ) : (
                        txt
                      )}
                    </p>
                  );
                })()}
                {(s as any).venue_radius_expanded ? (
                  <p
                    className="mt-1 text-[11px] text-amber-200/80"
                    data-testid="session-detail-radius-notice"
                  >
                    {t("sd.trust.radiusNotice")}
                  </p>
                ) : null}
              </div>

              <Row icon={<Users className="h-4 w-4 text-emerald-core" />}>
                {/* FR-F05: never render a meaningless "0 / 0 joined". When the
                    count is unknown or the session has no capacity set, say so
                    in words. (This route is still English-hardcoded; the shared
                    key is t("sessions.card.spotsOpen") once it is localised.) */}
                {joinedCount === null || !s.capacity
                  ? t("sd.row.spotsOpen")
                  : t("sd.row.joinedOf", { joined: joinedCount, total: s.capacity })}
              </Row>
            </div>

            {/* Compact prayer line + working Google directions in the header. */}
            <SessionQuickStrip
              variant="hero"
              sessionId={sessionId}
              startAt={s.start_at ?? null}
              lat={s.lat ?? null}
              lng={s.lng ?? null}
              venueName={s.venue_name ?? null}
              viewerId={authUser?.id ?? null}
              venueType={(s as any).venue_type ?? null}
              isPastSession={isPastSession}
            />


            <div className="mt-4">
              <CapacityBar taken={joinedCount} total={s.capacity} />
            </div>


            {s.status !== "cancelled" &&
              !isPastSession &&
              !removedByHost &&
              // A full session (or one the viewer is already waitlisted on)
              // must not claim "You'll join instantly" above the waitlist CTA.
              myPart?.status !== "waitlist" &&
              !(sessionIsFull && !isHost && !isJoinedPlayer) &&
              (() => {
                const copy = getJoinStateCopy({
                  access: (s as any).access,
                  isHost,
                  isMember: !!myPart && myPart.status !== "waitlist",
                  paid: (s.fee_cents ?? 0) > 0,
                  paymentVerified: myPayment?.status === "approved",
                  requestStatus: (myReqStatus ?? null) as any,
                });
                const toneClass =
                  copy.tone === "emerald"
                    ? "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow"
                    : copy.tone === "gold"
                      ? "border-gold/40 bg-gold/10 text-gold"
                      : copy.tone === "rose"
                        ? "border-destructive/40 bg-destructive/10 text-destructive"
                        : "border-border bg-card/60 text-mist";
                return (
                  <p
                    role="status"
                    className={`mt-4 rounded-2xl border px-4 py-2.5 text-center text-[12px] font-semibold ${toneClass}`}
                  >
                    {t(copy.title)}
                  </p>
                );
              })()}
          </div>
        </div>
      </section>

      <SessionSectionBoundary section="rsvp-pass" label={t("sd.section.rsvpPass")}>
      {isJoinedPlayer && (
        <section className="mt-6 px-5 space-y-4">
          <RsvpCard
            sessionId={sessionId}
            sessionTitle={s.title ?? "this session"}
            whenLabel={s.start_at ? formatSessionRangeLong(s.start_at, s.end_at ?? null, { locale }) : null}
            startAt={s.start_at ?? null}
            myStatus={(myPart?.rsvp_status as "pending" | "in" | "late" | "out") ?? "pending"}
            myEtaMin={(myPart?.rsvp_eta_min as number | null) ?? null}
            myReconfirmedAt={(myPart as any)?.reconfirmed_at ?? null}
          />

        </section>
      )}

      {/* Premium QR Attendance Pass + paid flow — joined participants only, non-host */}
      {!isHost && myPart && myPart.status !== "waitlist" && (
        <section
          ref={paymentSectionRef}
          className={`mt-6 space-y-4 px-5 transition-all duration-500 ${
            paymentHighlight
              ? "rounded-3xl ring-2 ring-emerald-core/70 [box-shadow:0_0_50px_-10px_oklch(0.62_0.16_160/0.55)]"
              : ""
          }`}
        >
          {s.fee_cents > 0 && !splitPaymentReady && !paymentChoiceOpen && (
            <p role="alert" className="rounded-xl border border-gold/40 p-3 text-xs text-gold">Cannot verify your selected payable amount. Do not pay until the package is confirmed.</p>
          )}
          {s.fee_cents > 0 && splitPaymentReady && !paymentChoiceOpen && (
            <CinematicPaymentStage
              sessionId={sessionId}
              feeLabel={splitConfig ? (splitPayFeeLabel ?? "Amount verifying") : `${(s.fee_cents / 100).toFixed(2)} ${s.currency ?? "MYR"}`}
              splitHalvesPackageLabel={splitPackageLabel}
              paymentQrUrl={splitConfig && !mySplitBooking ? null : (s as any).payment_qr_url ?? null}
            />
          )}
          {s.fee_cents > 0 &&
            myPayment &&
            (myPayment.status === "pending" || myPayment.status === "reupload_requested") && (
              <AwaitingApprovalCard
                referenceId={myPayment.reference_id ?? null}
                amountCents={myPayment.amount_cents ?? s.fee_cents}
                currency={s.currency ?? "MYR"}
                submittedAt={myPayment.created_at ?? null}
                queuePosition={queuePosition ?? null}
                status={myPayment.status}
              />
            )}
          <QrAttendancePass sessionId={sessionId} />
          {me?.id && (
            <ParticipantPaymentThread
              sessionId={sessionId}
              participantId={me.id}
              hostId={s.host_id ?? null}
            />
          )}
        </section>
      )}
      </SessionSectionBoundary>

      {!isHost && <MySessionAccessRequestsSection currentSessionId={sessionId} />}

      {!isPastSession && <HowThisSessionWorks viewerId={me?.id ?? null} />}

      <SessionSectionBoundary section="lineup-participants" label={t("sd.section.lineup")}>
      <section className="mt-6 px-5" data-session-section="participants">
        <YourTeamCallout sessionId={sessionId} meId={me?.id ?? null} />
        <div className="mt-4" />
        {showLineupBlock ? (
          <SessionLineupBlock
            splitHalvesCount={splitConfig?.halves_count ?? null}
            sessionId={sessionId}
            viewerId={authUser?.id ?? null}
            // While the picker is open its own pitch owns the spot controls; leaving
            // the block behind it pickable would put two identical buttons on screen.
            canPick={isJoinedPlayer && !!memberLineup && !memberLineup.mySpot && !pickOpen}
            canJoinAndPick={lineupJoinEligible && !pickOpen}
            onPick={handleLineupPick}
            onPickYourSpot={() => openPicker("claim")}
          />
        ) : (
          <ParticipantsSection
            participants={participants}
            meId={me?.id ?? null}
            isHost={isHost}
            sessionId={sessionId}
          />
        )}
        {authUser?.id && lineupText !== null && (
          <div data-testid="lineup-share-cta" className="mt-4 space-y-2 rounded-2xl border border-emerald-core/30 bg-emerald-core/5 p-4">
            <p className="text-sm font-semibold text-pearl">
              {splitConfig ? t("hk.lnSplit") : t("hk.lnGroup")}
            </p>
            <p className="text-xs text-mist">
              {(s.fee_cents ?? 0) > 0 && isJoinedPlayer && paidTick?.label !== "Paid"
                ? t("hk.lnUnpaid")
                : splitConfig
                  ? t("hk.lnSplitBody")
                  : t("hk.lnBody")}
            </p>
            <ShareLineupButton shareText={lineupText} />
          </div>
        )}
        {!isHost && isJoinedPlayer && s.host_id && me?.id && (
          <PlayerHostWhatsAppConsent sessionId={sessionId} />
        )}
        {!isHost && isJoinedPlayer && s.host_id && me?.id && (
          <Link
            to="/sessions/$sessionId/dm/$participantUserId"
            params={{ sessionId, participantUserId: me.id }}
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow/60"
          >
            {t("sd.messageHost")}
          </Link>
        )}
        <div className="mt-3">
          <TeamSheetDrawer
            sessionId={sessionId}
            trigger={
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow/60"
              >
                <Users className="h-3.5 w-3.5 text-emerald-glow" />
                {t("sd.viewTeamSheets")}
              </button>
            }
          />
        </div>
      </section>
      </SessionSectionBoundary>

      {(isHost || (myPart && myPart.status !== "waitlist")) && (
        <section className="mt-6 px-5">
          <Link
            to="/sessions/$sessionId/chat"
            params={{ sessionId }}
            className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3.5 transition hover:border-emerald-core/60"
          >
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
                <MessageCircle className="h-4 w-4" />
              </div>
              <div>
                <p className="font-display text-sm font-bold text-pearl">Session chat</p>
                <p className="text-[10px] uppercase tracking-[0.24em] text-mist">
                  {isPastSession
                    ? s.status === "cancelled"
                      ? "Read-only · cancelled"
                      : "Read-only · session ended"
                    : "Players only"}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              {isPastSession ? "View →" : "Open →"}
            </span>
          </Link>
        </section>
      )}

      <SessionQuickStrip
        sessionId={sessionId}
        startAt={s.start_at ?? null}
        lat={s.lat ?? null}
        lng={s.lng ?? null}
        venueName={s.venue_name ?? null}
        viewerId={authUser?.id ?? null}
        venueType={(s as any).venue_type ?? null}
        isPastSession={isPastSession}
        showLine={false}
      />

      <SessionSectionBoundary section="matchday-info" label={t("sd.section.matchday")}>
      <MatchdayInfo>
      {/* 030 T020 — one venue/prayer/Qibla surface with ONE retry. Role gates
          (host callout vs player card, host/joined prayer windows) live inside
          the surface, so the route no longer mounts six independent cards. */}
      <VenuePrayerSurface
        sessionId={sessionId}
        viewerId={authUser?.id ?? null}
        lat={s.lat ?? null}
        lng={s.lng ?? null}
        startAt={s.start_at ?? null}
        endAt={s.end_at ?? null}
        venueType={(s as any).venue_type ?? null}
        title={s.title ?? null}
        venueName={s.venue_name ?? null}
        venueAddress={s.venue_address ?? null}
        sport={s.sports?.name ?? null}
        playFormat={s.play_format ?? null}
        joinedCount={joinedCount}
        capacity={s.capacity ?? null}
        isHost={isHost}
        isJoinedPlayer={isJoinedPlayer}
        isPastSession={isPastSession}
        joinsLocked={!!s.joins_locked}
      />

      <section className="mt-4 px-5">
        <div className="rounded-3xl border border-border bg-card/60 p-5 shadow-elegant">
          <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            {t("sd.details")}
          </p>
          <SessionChipsGrouped
            session={s}
            input={{
              ...toSessionChipInput(s),
              is_completed: s.status === "completed",
            }}
            hideGroups={SPLIT_HALVES_RELEASE_ENABLED && (splitConfigLoading || splitConfigError || !!splitConfig) ? ["payment"] : undefined}
          />
          <SplitHalvesPriceChips config={splitConfig} />
        </div>
      </section>
      </MatchdayInfo>
      </SessionSectionBoundary>

      <SessionSectionBoundary section="reviews" label={t("sd.section.reviews")}>
      <section className="mt-6 px-5" data-session-section="reviews">
        <div className="mb-4 space-y-3" data-review-nudge-stack>
          {reviewCardKinds.includes("heads-up-host") && (
            <ReviewHeadsUpCard audience="host" startsAt={s.start_at ?? null} reviewsOpenAt={reviewEndAt} />
          )}
          {reviewCardKinds.includes("heads-up-player") && (
            <ReviewHeadsUpCard audience="player" startsAt={s.start_at ?? null} reviewsOpenAt={reviewEndAt} />
          )}
          {/* Host-only server progress returns counts only; unavailable/incomplete reads hide the line. */}
          {reviewCardKinds.includes("host-share") && (
            <HostReviewShareCard
              sessionTitle={s.title ?? "this session"}
              reviewUrl={reviewLink}
              joinedCount={reviewState?.hostReviewProgress?.joinedCount ?? (reviewState?.hostReviewProgress === null ? null : joinedCount)}
              reviewedCount={reviewState?.hostReviewProgress?.reviewedCount ?? null}
              windowEndsAt={reviewCloseAt}
            />
          )}
          {reviewCardKinds.includes("player-cta") && (
            <PlayerReviewCta
              reviewUrl={reviewLink}
              windowEndsAt={reviewCloseAt}
              alreadyReviewed={!!reviewState?.alreadyReviewed}
            />
          )}
        </div>
        {isPastSession && s.status === "completed" && (
              <SessionWrapupCard sessionId={sessionId} status={s.status} />
            )}

        <SessionReviewCard
          sessionId={sessionId}
          sessionTitle={s.title ?? "this session"}
          sessionSlug={(s as any).slug ?? null}
          ended={isPastSession && s.status !== "cancelled"}
          isHost={isHost}
          hasVerifiedCheckIn={reviewState?.kind === "verified" && !!reviewState?.canReview}
          alreadyReviewed={!!reviewState?.alreadyReviewed}
          reviewKind={reviewState?.kind ?? null}
          claimedAttendance={!!reviewState?.claimedAttendance}
        />

      {/* T142/T143 — reviews. The component decides host-vs-player-vs-nothing
          from one server read, so there is exactly one source of truth for who
          may review this session. */}
      <SessionReviewSection
        sessionId={sessionId}
        sessionTitle={s?.title ?? "this session"}
        isHost={isHost}
        canReview={!!reviewState?.canReview}
        alreadyReviewed={!!reviewState?.alreadyReviewed}
        reviewerKind={reviewState?.kind === "member" ? "member" : undefined}
        onSubmit={submitReview}
      />
      <SessionReviewList sessionId={sessionId} />
      {reviewError && (
        <p role="alert" className="mt-2 px-5 text-xs text-rose-200">
          {reviewError}
        </p>
      )}
      </section>
      </SessionSectionBoundary>

      <SessionSectionBoundary section="host-tools" label={t("sd.section.hostControls")}>
      <HostToolsSection isHost={isHost} recapSessionId={sessionId}
        recapEligible={s.visibility === "public" && s.status !== "cancelled"
          && Boolean(s.end_at && Number.isFinite(Date.parse(s.end_at)) && Date.parse(s.end_at) <= Date.now())}>
      {/* Sessions created before the paid-needs-a-QR rule existed can still be
          charging players with nothing to pay to, and no validator will ever
          run on them again. The host is the only one who can fix it, so tell
          the host, on the session, with the fix one tap away. */}
      {isHost &&
        sessionPaymentGap({
          fee_cents: s.fee_cents,
          payment_qr_url: (s as any).payment_qr_url,
        }) === "missing_qr" && (
          <section className="mt-6 px-5">
            <div className="rounded-2xl border border-gold/50 bg-gold/10 p-4">
              <p className="flex items-center gap-2 font-display text-sm font-bold text-gold">
                <ShieldCheck className="h-4 w-4" /> Players can&apos;t pay this session
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-mist">
                It charges {s.currency ?? "MYR"} {((s.fee_cents ?? 0) / 100).toFixed(2)} per player
                but has no DuitNow QR, so everyone who joins is asked for money with nothing to
                scan.
              </p>
              <button
                onClick={() => {
                  setManageFocus("access");
                  setManageOpen(true);
                }}
                className="mt-3 rounded-full bg-gold px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
              >
                {t("sd.addPaymentQr")}
              </button>
            </div>
          </section>
        )}

      {isHost && (
        <SessionSectionBoundary section="host-session-moment" label={t("sd.section.capacity")}>
        <section className="mt-6 px-5">
          <SessionFullMoment
            sessionId={sessionId}
            maxPlayers={s.capacity ?? null}
            isHost={isHost}
          />
        </section>
        </SessionSectionBoundary>
      )}

      {/* Host-only Smart Attendance controls + audit trail */}
      {isHost && s && (
        <SessionSectionBoundary section="host-attendance" label={t("sd.section.hostAttendance")}>
        <section className="mt-6 space-y-3 px-5">
          <HostAttendanceOverview sessionId={sessionId} startAt={s.start_at ?? null} />
          <HostAttendanceSettings
            sessionId={sessionId}
            capacity={s.capacity ?? null}
            initialMinConfirmed={(s as any).min_confirmed ?? null}
            initialAutoRelease={Boolean((s as any).auto_release_unconfirmed)}
          />
          {!isPastSession && <PrayerContextPanel key={prayerContextKey} sessionId={sessionId} />}
          {(!isPastSession || Boolean((s as any).ai_calls_enabled)) && (
            <AiConfirmCallsPanel
              sessionId={sessionId}
              initialEnabled={Boolean((s as any).ai_calls_enabled)}
            />
          )}
          <RsvpAuditTrail sessionId={sessionId} />
        </section>
        </SessionSectionBoundary>
      )}

      {/* Host quick-actions: manage, host ops, scanner, requests, payments */}
      {isHost && (
        <SessionSectionBoundary section="host-quick-actions" label={t("sd.section.hostQuick")}>
        <HostQuickActions
          sessionId={sessionId}
          access={(s as any).access ?? null}
          feeCents={s.fee_cents ?? 0}
          hostOpsNavigating={hostOpsNavigating}
          hostOpsError={hostOpsError}
          onOpenManage={() => setManageOpen(true)}
          onOpenHostOperations={openHostOperations}
        />
        </SessionSectionBoundary>
      )}

      {isHost && s && (
        <SessionSectionBoundary section="host-session-manage" label={t("sd.section.manage")}>
        <div data-session-admin-ui data-session-id={sessionId}>
          <ManageSessionSheet
            open={manageOpen}
            focusView={manageFocus}
            onClose={() => {
              setManageOpen(false);
              setManageFocus(undefined);
            }}
            session={{
              id: s.id,
              title: s.title,
              description: s.description ?? null,
              start_at: s.start_at,
              end_at: s.end_at ?? null,
              venue_id: (s as any).venue_id ?? null,
              venue_name: s.venue_name ?? null,
              venue_address: s.venue_address ?? null,
              venue_city: (s as any).venue_city ?? null,
              venue_type: s.venue_type ?? "outdoor",
              lat: s.lat ?? null,
              lng: s.lng ?? null,
              sport_id: (s as any).sport_id ?? null,
              sport_name: s.sports?.name ?? null,
              sport_slug: (s.sports as any)?.slug ?? null,
              capacity: s.capacity ?? 0,
              fee_cents: s.fee_cents ?? 0,
              currency: s.currency ?? "MYR",
              min_skill: s.min_skill ?? null,
              joins_locked: (s as any).joins_locked ?? false,
              status: s.status ?? "scheduled",
              slug: (s as any).slug ?? null,
            }}
          />
        </div>
        </SessionSectionBoundary>
      )}

      {isHost && (
        <SessionSectionBoundary section="host-invites" label={t("sd.section.invites")}>
        <SessionInvitesSection
          sessionId={sessionId}
          session={{
            title: s.title,
            sport: s.sports?.name ?? null,
            start_at: s.start_at,
            venue_name: s.venue_name,
            venue_address: s.venue_address,
            capacity: s.capacity ?? null,
            joined_count: (s as any).joined_count ?? null,
            host_name: (s as any).host?.display_name ?? null,
          }}
        />
        </SessionSectionBoundary>
      )}
      {isHost && (s as any).access === "private" && (
        <SessionAccessRequestsSection sessionId={sessionId} />
      )}
      </HostToolsSection>
      </SessionSectionBoundary>

      <SessionSectionBoundary section="share" label={t("sd.section.share")}>
      <section className="mt-6 px-5">
        <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          {isHost ? t("hk.shHost") : isJoinedPlayer ? t("hk.shVibe") : t("hk.shShare")}
        </h3>
        {isJoinedPlayer ? (
          <>
            <button
              type="button"
              onClick={() => setPlayerShareOpen(true)}
              className="group relative w-full overflow-hidden rounded-2xl border border-[var(--border-active-emerald)] bg-gradient-onyx p-5 text-left shadow-depth-2 transition-transform duration-200 active:scale-[0.99]"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full blur-3xl"
                style={{ background: "oklch(0.68 0.16 158 / 0.28)" }}
              />
              <div className="relative flex items-center gap-4">
                <div className="grid h-12 w-12 place-items-center rounded-xl border border-[var(--border-active-emerald)] bg-card text-emerald-glow">
                  <SparklesIcon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                    Community Builder · Your invitation
                  </p>
                  <p className="mt-1 line-clamp-2 font-display text-sm font-bold leading-snug text-pearl sm:text-base">
                    Invite your squad · Earn Builder XP
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-mist">
                    Your ILWIR invitation rewards successful joins · separate from Share lineup.
                  </p>
                </div>
                <ArrowRight className="h-5 w-5 text-mist transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
            <div className="mt-2.5 grid grid-cols-2 gap-2" data-testid="joined-player-calendar-strip">
              <a
                href={buildGoogleCalendarUrl({
                  title: s.title,
                  description: s.notes ?? undefined,
                  location: s.venue_name ?? s.address ?? undefined,
                  start: new Date(s.start_at),
                  end: s.end_at ? new Date(s.end_at) : null,
                  url: `https://ilwirsports.app/sessions/${s.id}`,
                  tzid: (s as any).timezone ?? "Asia/Kuala_Lumpur",
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-border bg-card px-3 text-xs font-semibold text-pearl transition hover:border-emerald-core/50"
              >
                <Calendar className="h-3.5 w-3.5 text-emerald-glow" />
                Google Calendar
              </a>
              <button
                type="button"
                onClick={() => {
                  const ics = buildIcs({
                    uid: s.id,
                    title: s.title,
                    description: s.notes ?? undefined,
                    location: s.venue_name ?? s.address ?? undefined,
                    start: new Date(s.start_at),
                    end: s.end_at ? new Date(s.end_at) : null,
                    url: `https://ilwirsports.app/sessions/${s.id}`,
                    tzid: (s as any).timezone ?? "Asia/Kuala_Lumpur",
                  });
                  downloadIcs(`ilwir-${s.id.slice(0, 8)}`, ics);
                  toast.success(t("sd.cal.downloaded"));
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-border bg-card px-3 text-xs font-semibold text-pearl transition hover:border-gold/50"
              >
                <Calendar className="h-3.5 w-3.5 text-gold" />
                Apple / .ics
              </button>
            </div>
            <PlayerShareSheet
              open={playerShareOpen}
              onClose={() => setPlayerShareOpen(false)}
              session={s}
              joinedCount={joinedCount}
              player={{
                id: me!.id,
                displayName:
                  (myPart as any)?.profiles?.display_name ??
                  (me as any)?.user_metadata?.full_name ??
                  null,
                avatarUrl: (myPart as any)?.profiles?.avatar_url ?? null,
              }}
            />
          </>
        ) : (
          <ShareSheet session={s} isHost={isHost} joinedCount={joinedCount} />
        )}
      </section>
      </SessionSectionBoundary>

      <DuaBeforeLeavingModal
        open={showDua}
        onClose={() => {
          setPendingJoinPick(null);
          setShowDua(false);
        }}
        onConfirm={confirmJoinIntent}
        onSkip={() => void confirmJoinIntent()}
        loading={acting}
        mode="join"
      />

      {lineupEnabled && memberLineup && (
        <PickSpotSheet
          open={pickOpen}
          onOpenChange={setPickOpen}
          sessionId={sessionId}
          view={memberLineup}
          mode={pickMode}
          isFree={(s?.fee_cents ?? 0) <= 0}
          isSessionFull={sessionIsFull}
          splitHalvesConfig={splitConfig}
          initial={pickInitial}
          initialTeamIndex={pickMode === "join" ? (joinPickDraft?.teamIndex ?? null) : null}
          onSelectionChange={setJoinPickDraft}
          onJoinPaid={joinPaidFromPicker}
          onProfileRequired={requestProfileForSpot}
          onJoinWaitlist={joinWaitlistFromPicker}
          onDone={(result) => void onPickerDone(result)}
          onRefresh={() => {
            void qc.invalidateQueries({ queryKey: ["session-lineup", sessionId] });
            void qc.invalidateQueries({ queryKey: ["session", sessionId] });
          }}
        />
      )}

      {youreIn && youreIn.free && !paymentChoiceOpen &&
        youreInTick && lineupText !== null && memberLineup && s && (
        <YoureInSheet
          sessionTitle={String(s.title ?? "Session")}
          spotLabel={`${memberLineup.teams.find((team) => team.index === youreIn.teamIndex)?.name ?? t("sessions.lineup.teamFallback", { n: youreIn.teamIndex + 1 })} · ${youreIn.slot === "SUB" ? t("sessions.lineup.sub") : lineupSlotLabel(memberLineup.sport, memberLineup.format, memberLineup.formation, youreIn.slot)}`}
          tick={youreInTick}
          shareText={lineupText}
          groupUrl={privateLinksQuery.data ?? null}
          onClose={() => setYoureIn(null)}
        />
      )}

      <AddPhoneToJoinSheet
        open={showPhoneSheet}
        onOpenChange={setShowPhoneSheet}
        joining={acting}
        feeLabel={
          (s.fee_cents ?? 0) > 0
            ? `${s.currency ?? "MYR"} ${((s.fee_cents ?? 0) / 100).toFixed(2)} per person`
            : null
        }
        onSavedJoin={() => void resumeJoinAfterProfile()}
      />

      <SetCategoryToJoinSheet
        open={showCategorySheet}
        onOpenChange={setShowCategorySheet}
        joining={acting}
        onSavedJoin={() => void resumeJoinAfterProfile()}
      />

      <AlertDialog open={leaveConfirmOpen} onOpenChange={setLeaveConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {myPart?.status === "waitlist"
                ? t("sd.leave.waitlistTitle")
                : t("sd.leave.title")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {myPart?.status === "waitlist"
                ? t("sd.leave.waitlistBody")
                : (s.fee_cents ?? 0) > 0
                  ? t("sd.leave.bodyPaid")
                  : t("sd.leave.body")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={acting}>{t("sd.leave.stay")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={acting}
              onClick={() => {
                setLeaveConfirmOpen(false);
                void doLeave();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("sd.leave.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={cancelConfirmOpen && s.status !== "cancelled"} onOpenChange={setCancelConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("sd.cancel.title", { title: s.title })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("sd.cancel.body")}
              {showSeriesChoices && (
                <>
                  <span className="mt-2 block">
                    {t("sd.cancel.onlyOneNote", { count: String(seriesInfo!.otherCount) })}
                  </span>
                  <span className="mt-1 block">{t("sd.cancel.seriesNote")}</span>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel disabled={acting}>{t("sd.cancel.keep")}</AlertDialogCancel>
            {showSeriesChoices ? (
              <>
                <AlertDialogAction
                  disabled={acting || s.status === "cancelled"}
                  onClick={() => void doCancel()}
                  className="bg-white/10 text-foreground hover:bg-white/20"
                >
                  {t("sd.cancel.onlyOne")}
                </AlertDialogAction>
                <AlertDialogAction
                  disabled={acting || s.status === "cancelled"}
                  onClick={() => void doCancelSeries()}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {t("sd.cancel.series", { count: String(seriesInfo!.scheduledCount) })}
                </AlertDialogAction>
              </>
            ) : (
              <AlertDialogAction
                disabled={acting || s.status === "cancelled"}
                onClick={() => void doCancel()}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {t("sd.cancel.confirm")}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SessionDetailActionBar
        session={s}
        sessionId={sessionId}
        meId={me?.id ?? null}
        isHost={isHost}
        isPastSession={isPastSession}
        end={end}
        myPart={myPart}
        removedByHost={removedByHost}
        joinedCount={joinedCount}
        acting={acting}
        accessState={accessState as any}
        accessLoading={accessLoading}
        accessError={accessError}
        myReqStatus={myReqStatus}
        onCancelSession={() => void openCancelConfirm()}
        onLeave={() => setLeaveConfirmOpen(true)}
        onRequestAccess={doRequestAccess}
        onCancelRequest={doCancelRequest}
        onJoinIntent={openJoinIntent}
        splitHalves={splitConfig}
      />
    </div>
  );
}

function SessionClubChip({ clubId }: { clubId: string }) {
  const fetchPreview = useServerFn(getClubPublicPreview);
  const { data } = useQuery({
    queryKey: ["club-chip", clubId],
    queryFn: () => fetchPreview({ data: { id: clubId } }),
    staleTime: 5 * 60_000,
  });
  const name = (data as any)?.name as string | undefined;
  if (!name) return null;
  return (
    <section className="px-5 pt-4" data-testid="session-club-chip">
      <Link
        to="/clubs/$clubId"
        params={{ clubId }}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gold/30 bg-card px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold hover:border-gold/60 transition-colors"
      >
        <Users className="h-3.5 w-3.5" />
        <span className="max-w-[60vw] truncate">{name}</span>
        <ArrowRight className="h-3 w-3" />
      </Link>
    </section>
  );
}
