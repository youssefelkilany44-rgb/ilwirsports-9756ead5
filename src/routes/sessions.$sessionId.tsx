import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { StaffSessionChip } from "@/components/staff/StaffSessionChip";
import { GoldenBadge } from "@/components/sessions/GoldenBadge";
import { RsvpCard } from "@/components/sessions/RsvpCard";
import { HostAttendanceSettings } from "@/components/sessions/HostAttendanceSettings";
import { HostAttendanceOverview } from "@/components/sessions/HostAttendanceOverview";
import { AiConfirmCallsPanel } from "@/components/sessions/AiConfirmCallsPanel";
import { PrayerContextPanel } from "@/components/sessions/PrayerContextPanel";
import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";
import { PrayerAwareCallout } from "@/components/sessions/PrayerAwareCallout";
import { GoldenHeroStrip } from "@/components/sessions/GoldenHeroStrip";
import { ClubFixtureHeader } from "@/components/sessions/ClubFixtureHeader";

import { RsvpAuditTrail } from "@/components/sessions/RsvpAuditTrail";
import { getRosterReliability } from "@/lib/session-attendance.functions";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { HelpCircle } from "lucide-react";

import { ArenaLiveStrip } from "@/components/sessions/ArenaLiveStrip";
import { GoldenStaffToggle } from "@/components/sessions/GoldenStaffToggle";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { trackVenueTrustLineClick } from "@/lib/venue-badge-analytics";

import { useVenueBadgeFallbackHint } from "@/lib/venue-badge-hint";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { directJoinCtaLabel } from "@/lib/session-cta";
import { friendlyError } from "@/lib/friendly-error";
import {
  formatSessionRangeLong,
  formatDate,
  formatTime,
  formatTimeZone,
} from "@/lib/format-datetime";
import { formatCountdown } from "@/lib/countdown";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ArrowLeft, MapPin, Calendar, Users, QrCode, ScanLine, Loader2, Trash2, MessageCircle, Clock, ShieldCheck, ShieldQuestion, LayoutDashboard, ArrowRight, Lock, BadgeCheck } from "lucide-react";
import { ChampionCelebration } from "@/components/celebrate/ChampionCelebration";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { getClientUserId } from "@/lib/require-auth-client";
import { requireAuthClient } from "@/lib/require-auth-client";
import {
  cancelSession,
  cancelSessionAccessRequest,
  getMySessionAccessRequest,
  getMySessionAccessState,
  getSessionDetail,
  joinSession,
  leaveSession,
  markSessionValidationCelebrationSeen,
  redeemSessionInvite,
  requestSessionAccess,
  setMySessionPosition,
} from "@/lib/sessions.functions";
import { sessionPaymentGap } from "@/lib/session-payment-rules";
import { PositionPicker } from "@/components/sessions/PositionPicker";
import { sportUsesPositions } from "@/lib/squad-composition";
import { CapacityBar } from "@/components/sessions/CapacityBar";
import { DuaBeforeLeavingModal } from "@/components/sessions/DuaBeforeLeavingModal";
import { ShareSheet } from "@/components/sessions/ShareSheet";
import { PlayerShareSheet } from "@/components/sessions/PlayerShareSheet";
import { MutualContextChip } from "@/components/identity/MutualContextChip";
import YourTeamCallout from "@/components/sessions/YourTeamCallout";
import { useMutualContext } from "@/hooks/use-mutual-context";
import { recordShareReferral } from "@/lib/player-share.functions";
import { trackShareEvent } from "@/lib/share-analytics";
import { SessionMapView } from "@/components/sessions/SessionMapView";
import { PremiumSessionMap } from "@/components/sessions/PremiumSessionMap";
import { ManageSessionDebugDrawer } from "@/components/sessions/ManageSessionDebugDrawer";
import { isDebugSurfaceVisible } from "@/lib/debug-visibility";
import {
  installManageSessionHydrationProbe,
  logManageSession,
} from "@/lib/debug/manage-session-log";
import { useStaffPermissions } from "@/hooks/use-staff-permissions";
import { SessionFullMoment } from "@/components/sessions/SessionGrowthMoments";
import { StickyBottomLayout } from "@/components/layout/StickyBottomLayout";
import { PrivacyBadge } from "@/components/sessions/PrivacyBadge";
import { AccessBadge } from "@/components/sessions/AccessBadge";
import { AccessChip } from "@/components/sessions/AccessChip";
import {
  SessionChips,
  SessionChipsGrouped,
  toSessionChipInput,
} from "@/components/sessions/SessionChips";
import { WeatherCompanion } from "@/components/sessions/WeatherCompanion";
import { PrivacyManagerSheet } from "@/components/sessions/PrivacyManagerSheet";
import { ManageSessionSheet } from "@/components/sessions/ManageSessionSheet";
import { PremiumButton, CompletionScene } from "@/components/ui/ilwir";
import { Settings2 } from "lucide-react";
import {
  evaluateSessionAccess,
  getJoinStateCopy,
  isApprovalRequiredError,
  isPrivateAccessError,
} from "@/lib/session-access";
import { SessionInvitesSection } from "@/components/sessions/SessionInvitesSection";
import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";
import { MySessionAccessRequestsSection } from "@/components/sessions/MySessionAccessRequestsSection";
import { AccessTimeline } from "@/components/sessions/AccessTimeline";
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
import { track } from "@/lib/analytics";
import { DiamondIcon as SparklesIcon } from "@/components/ui/ilwir/DiamondIcon";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

installManageSessionHydrationProbe("route:sessions.$sessionId");

function SessionDetailUnavailable({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+2rem)]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/sessions" />
        <h1 className="flex-1 truncate font-display text-base font-bold text-pearl">Session</h1>
      </header>
      <main className="flex min-h-[60vh] items-center justify-center px-5 text-center">
        <div className="max-w-sm rounded-3xl border border-border bg-gradient-onyx p-6 shadow-elegant">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
            <Calendar className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-pearl">Session not ready</h2>
          <p className="mt-2 text-sm leading-relaxed text-mist">{message}</p>
          <div className="mt-5 flex flex-col items-center gap-2">
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex rounded-full bg-primary px-5 py-2 text-sm font-bold uppercase tracking-[0.18em] text-primary-foreground"
              >
                Try again
              </button>
            ) : null}
            <Link
              to="/sessions"
              className="inline-flex rounded-full border border-border px-5 py-2 text-sm font-bold uppercase tracking-[0.18em] text-pearl"
            >
              Back to sessions
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { BackButton } from "@/components/navigation/BackButton";
import { SessionWrapupCard } from "@/components/sessions/SessionWrapupCard";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/sessions/$sessionId")({
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ invite: z.string().min(8).max(120).optional() }).parse(s),
  beforeLoad: async ({ params }) => {
    if (!UUID_RE.test(params.sessionId)) {
      throw redirect({ to: "/sessions" });
    }
    if (typeof window === "undefined") return;
    await requireAuthClient({ from: `/sessions/${params.sessionId}` });
  },
  head: () => ({ meta: [{ title: "Session — ILWIR" }] }),
  component: SessionDetailPage,
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      source="route:sessions.$sessionId"
      error={error}
      reset={reset}
      title="Couldn't load this session"
      description="Something went wrong loading this session. Please try again."
      primary={{ kind: "retry", label: "Retry" }}
      secondary={{ kind: "link", to: "/sessions", label: "Go back" }}
    />
  ),
  notFoundComponent: () => (
    <RouteErrorFallback
      source="route:sessions.$sessionId:notfound"
      error={new Error("session not found")}
      reset={() => {}}
      title="Session not found"
      description="This session may have been removed or is no longer available."
      primary={{ kind: "link", to: "/sessions", label: "Browse sessions" }}
    />
  ),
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
          <SessionDetailUnavailable
            message={
              f.kind === "not_found"
                ? "This session isn't available."
                : "We couldn't load this session right now. Please try again."
            }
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
  const [showDua, setShowDua] = useState(false);
  const [acting, setActing] = useState(false);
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
  const paymentSectionRef = useRef<HTMLElement | null>(null);

  const redeem = useServerFn(redeemSessionInvite);
  useEffect(() => {
    if (!invite) return;
    let cancel = false;
    (async () => {
      try {
        await redeem({ data: { token: invite } });
        if (!cancel) {
          toast.success("Invite accepted");
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
        }
      } catch (e: any) {
        console.error("[session-detail] redeem invite failed", e);
        if (!cancel) {
          const f = friendlyError(e, "accept this invite");
          toast.error(f.title, { description: f.description });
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
  const markCelebrationSeen = useServerFn(markSessionValidationCelebrationSeen);

  useEffect(() => setMounted(true), []);

  const {
    data: rawData,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => fetchDetail({ data: { id: sessionId } }),
    // Resilience: a transient refetch (e.g. right after a lock/venue edit,
    // during a token refresh, or a momentary network blip) must NOT eject
    // the host from the sheet with "Session not found". Retry transient
    // failures automatically and keep the previous good snapshot on screen
    // while the retry runs.
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
    refetchOnWindowFocus: false,
    placeholderData: (prev) => prev,
  });
  // Preserve the last-known-good session across refetches. If a background
  // refetch returns { session: null, error: "NOT_FOUND"|"QUERY_FAILED" }
  // (host token race, RLS blip after mutation, etc.), keep showing the
  // previous session rather than blanking the page. Only a genuine miss —
  // no prior data AND a real not-found — surfaces the unavailable view.
  const lastGoodRef = useRef<any>(null);
  const lastGoodAtRef = useRef<number>(0);
  const missStreakRef = useRef<number>(0);
  if (rawData && (rawData as any).session) {
    lastGoodRef.current = rawData;
    lastGoodAtRef.current = Date.now();
    missStreakRef.current = 0;
  } else if (rawData && !(rawData as any).session) {
    missStreakRef.current += 1;
  }
  // Serving stale = we have last-good, but the freshest payload came back null.
  const servingStale = !!lastGoodRef.current && !!rawData && !(rawData as any).session;
  // Stable 404: only surface "not found" once we have (a) no prior good data
  // AND (b) two consecutive NOT_FOUND responses OR a hard error — a single
  // transient null right after a mutation is never enough to eject.
  const stable404 =
    !lastGoodRef.current && (rawData as any)?.error === "NOT_FOUND" && missStreakRef.current >= 2;
  const data = rawData && (rawData as any).session ? rawData : (lastGoodRef.current ?? rawData);

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const __uid = getClientUserId();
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
  useVenueBadgeFallbackHint(s ? [s] : null);
  const participants = ((data as any)?.participants ?? []) as any[];
  // Canonical active-roster count: joined + attended (canonical seam mirrored server-side in getSessionJoinedCount).
  // Graceful fallback: if participants failed to load (permissions/network), fall back to
  // the server-side joined_count on the session record so joined count + RSVP still render.
  const participantsJoinedCount = participants.filter(
    (p) => p.status === "joined" || p.status === "attended",
  ).length;
  const fallbackJoinedCount = Number((sBase as any)?.joined_count ?? 0) || 0;
  const joinedCount = participants.length > 0 ? participantsJoinedCount : fallbackJoinedCount;
  const isHost = !!s && me?.id === s.host_id;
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
      toast.error("Couldn't save your position", { description: e?.message });
    } finally {
      setPositionBusy(false);
    }
  }
  const isJoinedPlayer =
    !isHost && !!myPart && (myPart.status === "joined" || myPart.status === "attended");
  const [playerShareOpen, setPlayerShareOpen] = useState(false);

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

  // ───── Realtime: flip QR pass + cards when payment is approved or
  // venue confirmation lands. The QrAttendancePass also subscribes, but
  // mirroring the invalidation here keeps the page-level state in sync.
  useEffect(() => {
    if (!me?.id || !s?.id) return;
    const ch = supabase
      .channel(`detail-${sessionId}-${me.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participant_payments",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: any) => {
          const row = payload.new ?? payload.old;
          if (row?.user_id === me.id || isHost) {
            qc.invalidateQueries({ queryKey: ["session", sessionId] });
            qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
          qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_access_requests",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: any) => {
          const row = payload.new ?? payload.old;
          if (row?.user_id === me.id || isHost) {
            qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me.id] });
            qc.invalidateQueries({ queryKey: ["my-access-requests"] });
            qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
          }
        },
      )
      .on(
        // Host/co-host edits to the session row (lock joins, reschedule,
        // venue change, fee, capacity, visibility…) propagate live to
        // every viewer with the detail page open.
        //
        // ROOT-CAUSE FIX (lock ejects host to "Session not found"):
        // previously this called `invalidateQueries(["session", …])` which
        // triggered a background refetch. Right after a lock/unlock the
        // server occasionally returned `{ session: null }` (RLS/replication
        // race between the UPDATE committing and the follow-up SELECT
        // through the fresh publishable client), which blanked the host
        // to "Session not ready / Session not found".
        // The realtime payload already carries `payload.new` with the
        // fresh row — patch the cache in place. Zero refetch, zero race.
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` },
        (payload: any) => {
          const fresh = payload?.new;
          logManageSession(sessionId, "realtime:sessions", {
            event: payload?.eventType ?? "UPDATE",
            joins_locked: fresh?.joins_locked ?? null,
            status: fresh?.status ?? null,
          });
          if (fresh && fresh.id === sessionId) {
            qc.setQueryData(["session", sessionId], (prev: any) => {
              if (!prev?.session) return prev;
              return { ...prev, session: { ...prev.session, ...fresh } };
            });
            logManageSession(sessionId, "cache:patch", {
              key: ["session", sessionId],
              joins_locked: fresh?.joins_locked ?? null,
            });
          }
          qc.invalidateQueries({ queryKey: ["session-change-history", sessionId] });
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [me?.id, sessionId, qc, isHost, s?.id]);

  const requestAccessFn = useServerFn(requestSessionAccess);
  const cancelAccessFn = useServerFn(cancelSessionAccessRequest);
  const getMyAccessReqFn = useServerFn(getMySessionAccessRequest);
  const isPrivateAccess = (s as any)?.access === "private";

  const { data: myAccessReq } = useQuery({
    queryKey: ["my-access-request", sessionId, me?.id],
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
  // private squad gating). Honest "Invite required" / "Join" rendering
  // without waiting for the server RPC to reject the click.
  const fetchAccessState = useServerFn(getMySessionAccessState);
  const { data: accessState } = useQuery({
    queryKey: ["session-access-state", sessionId, me?.id],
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

  if (isLoading && !lastGoodRef.current) {
    return <SessionDetailSkeleton />;
  }

  if (!s) {
    // Only surface the unavailable screen if we have NEVER seen a good
    // session for this route mount AND the miss is stable (two consecutive
    // NOT_FOUND responses or a hard error). A transient `{session:null}`
    // right after a mutation just shows a skeleton and lets the next
    // refetch settle the state.
    if (lastGoodRef.current || !stable404) {
      return <SessionDetailSkeleton />;
    }
    const errCode = (data as any)?.error;
    // Log real error for debugging; never surface raw internals to user.
    console.error("[session-detail] unavailable", { errCode, data });
    const isNotFound = errCode === "NOT_FOUND";
    const reason = isNotFound
      ? "This session isn't available."
      : "We couldn't load this session right now. Please try again.";
    return (
      <SessionDetailUnavailable
        message={reason}
        onRetry={
          isNotFound
            ? undefined
            : () => {
                toast.info("Retrying…");
                refetch().then((r) => {
                  if ((r.data as any)?.session) toast.success("Session loaded");
                  else
                    toast.error("We couldn't load this session", {
                      description: "Please try again.",
                      action: { label: "Retry", onClick: () => refetch() },
                    });
                });
              }
        }
      />
    );
  }

  async function doJoin() {
    // Reentrance guard: prevents double-fire of join_attempt/join_success when
    // realtime invalidations or rapid taps re-enter doJoin before the first
    // call resolves.
    if (joinInFlightRef.current) return;
    joinInFlightRef.current = true;
    setShowDua(false);
    setActing(true);
    const flow = (s.fee_cents ?? 0) > 0 ? "paid" : "free";
    track("join_attempt", {
      session_id: sessionId,
      flow,
      fee_cents: s.fee_cents ?? 0,
      capacity_left: Math.max(0, (s.capacity ?? 0) - joinedCount),
      __dedupe_key: `${sessionId}:${flow}`,
      __dedupe_ms: 3000,
    });
    try {
      const r: any = await join({ data: { id: sessionId } });
      if (r?.error) {
        track("join_failed", { session_id: sessionId, flow, error: r.error });
        if (r.error === "UNAUTHORIZED") {
          toast.error("Sign in required", {
            description: "Please sign in again before joining this session.",
          });
          // Carry the session back. Without the redirect this dropped a player
          // who tapped Join onto the homepage, with the session they wanted
          // nowhere in sight and the moment of intent already gone.
          navigate({
            to: "/login",
            search: { redirect: `/sessions/${sessionId}` } as never,
          });
          return;
        }
        throw new Error(r.message ?? "Could not join session");
      }
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      const outcome = r?.status === "waitlist" ? "waitlist" : flow;
      track("join_success", {
        session_id: sessionId,
        flow,
        outcome,
        __dedupe_key: `${sessionId}:${outcome}`,
        __dedupe_ms: 5000,
      });
      if (r?.status === "waitlist") {
        setJoinedScene("waitlist");
      } else if ((s.fee_cents ?? 0) > 0) {
        // Paid: stay on page, scroll to payment selector and pulse it.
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
        // The host may have toggled the session to Request Approval (or
        // revoked an earlier approval) between render and tap. Pull the
        // latest state so the UI flips to Request access without a refresh.
        qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me?.id] });
        qc.invalidateQueries({ queryKey: ["session", sessionId] });
        toast.message("Approval required", {
          description: "This is a private session. Tap “Request access” to ask the host.",
        });
      } else if (isPrivateAccessError(e?.message)) {
        toast.error("Invite required", {
          description: "This is a private session. Ask the host for an invite link to join.",
        });
      } else {
        console.error("[session-detail] join failed", e);
        const f = friendlyError(e, "join this session");
        toast.error(f.title, {
          description: f.description,
          action:
            f.kind === "profile"
              ? {
                  label: "Update profile",
                  onClick: () => navigate({ to: "/settings/account/edit" }),
                }
              : undefined,
        });
      }
    } finally {
      setActing(false);
      joinInFlightRef.current = false;
    }
  }

  async function doRequestAccess() {
    setActing(true);
    try {
      await requestAccessFn({ data: { session_id: sessionId } });
      toast.success("Request sent", {
        description: "The host will review your request shortly.",
      });
      qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me?.id] });
    } catch (e: any) {
      console.error("[session-detail] request access failed", e);
      const f = friendlyError(e, "send this request");
      toast.error(f.title, { description: f.description });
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
      toast.success("Request withdrawn");
      qc.invalidateQueries({ queryKey: ["my-access-request", sessionId, me?.id] });
      qc.invalidateQueries({ queryKey: ["my-access-requests"] });
    } catch (e: any) {
      console.error("[session-detail] cancel access request failed", e);
      // Rollback on failure.
      if (prev !== undefined) {
        qc.setQueryData(["my-access-request", sessionId, me?.id], prev);
      }
      const f = friendlyError(e, "withdraw this request");
      toast.error(f.title, { description: f.description });
    } finally {
      setActing(false);
    }
  }

  async function doLeave() {
    setActing(true);
    const prev = qc.getQueryData<any>(["session", sessionId]);
    if (prev && me?.id) {
      qc.setQueryData(["session", sessionId], {
        ...prev,
        participants: (prev.participants ?? []).filter((p: any) => p.user_id !== me.id),
      });
    }
    try {
      await leave({ data: { id: sessionId } });
      toast.success("Left the session");
      setJustLeft(true);
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } catch (e: any) {
      console.error("[session-detail] leave failed", e);
      if (prev) qc.setQueryData(["session", sessionId], prev);
      const f = friendlyError(e, "leave this session");
      toast.error(f.title, { description: f.description });
    } finally {
      setActing(false);
    }
  }

  async function doCancel() {
    if (!confirm("Cancel this session?")) return;
    setActing(true);
    try {
      await cancelFn({ data: { id: sessionId } });
      toast.success("Session cancelled");
      navigate({ to: "/sessions" });
    } catch (e: any) {
      console.error("[session-detail] cancel session failed", e);
      const f = friendlyError(e, "cancel this session");
      toast.error(f.title, { description: f.description });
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
      const message = "Host dashboard is unavailable for this session.";
      setHostOpsError(message);
      toast.error(message);
      return;
    }

    if (!isHost) {
      event.preventDefault();
      const message = "Only the session host can open Host Operations.";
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

  return (
    <div
      className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+7.5rem)]"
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
        eyebrow="Waitlist secured"
        title="You're next in line."
        subtitle="We'll ping you the moment a spot opens. Stay warm."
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
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/sessions" />
        <h1 className="flex-1 truncate font-display text-base font-bold text-pearl flex items-center gap-2 min-w-0">
          <span className="truncate">{s.title}</span>
          {(s as any).is_golden && <GoldenBadge showTooltip />}
          {(s as any).is_validated_session && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
              title="At least one non-host player scanned in"
              aria-label="Validated session"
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
            aria-label="Manage privacy"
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
        title="Session validated ✓"
        subtitle="A real player scanned in. Nice hosting."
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
                <span className="font-semibold text-pearl">Scan window closed.</span> This session
                ended without a validating player scan, so it stays unvalidated.
              </p>
            ) : (
              <p className="leading-snug">
                <span className="font-semibold text-pearl">Not validated yet.</span> Get 1 real
                player scan to validate this session.
              </p>
            )}
          </div>
        </section>
      )}

      <ArenaLiveStrip sessionId={sessionId} />

      {(s as any).is_golden && (
        <GoldenHeroStrip
          goldenSource={(s as any).golden_source ?? null}
          isHost={isHost}
          canScanIn={!!myPart && s.status !== "cancelled" && !isPastSession}
        />
      )}

      <ClubFixtureHeader
        fixture={(data as any)?.club_fixture ?? null}
      />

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

      <section className="px-5 pt-4">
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
            />
            {s.status === "cancelled" && (
              <span className="ml-2 inline-block rounded-full bg-destructive/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-destructive">
                Cancelled
              </span>
            )}

            <h2 className="mt-3 font-display text-[26px] leading-tight font-bold tracking-tight text-pearl">
              {s.title}
            </h2>
            {(() => {
              const v = (s.visibility ?? "public") as string;
              const label =
                v === "club"
                  ? "Club only · Visible to members"
                  : v === "private"
                    ? "Private link · Hidden from feed"
                    : v === "unlisted"
                      ? "Unlisted · Hidden from feed"
                      : "Public · Anyone can discover";
              return (
                <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.18em] text-mist">
                  {label}
                </p>
              );
            })()}
            {heroMotivation && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-gold ring-1 ring-gold/20">
                <SparklesIcon className="h-3 w-3" />
                {heroMotivation}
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
                    Hosted by
                  </p>
                  <p className="flex items-center gap-1 truncate text-sm font-semibold text-pearl">
                    <span className="truncate">
                      {hostProfile.display_name ?? hostProfile.username ?? "Host"}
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
                <span className="sr-only">Session time: </span>
                {formatSessionRangeLong(s.start_at, s.end_at ?? null)}
              </Row>
              <Row icon={<MapPin className="h-4 w-4 text-emerald-core" />}>
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span>{s.venue_name ?? s.venue_address ?? "Venue TBD"}</span>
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
                  const txt = `${count} session${count === 1 ? "" : "s"} hosted here`;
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
                    Showing this venue from a wider search radius — nothing closer matched your
                    sport yet.
                  </p>
                ) : null}
              </div>

              <Row icon={<Users className="h-4 w-4 text-emerald-core" />}>
                {joinedCount} / {s.capacity} joined
              </Row>
            </div>

            <WeatherCompanion
              venueType={(s as any).venue_type ?? "outdoor"}
              lat={s.lat}
              lng={s.lng}
              startAt={s.start_at}
            />

            <div className="mt-4">
              <CapacityBar taken={joinedCount} total={s.capacity} />
            </div>

            {isPastSession && s.status === "completed" && (
              <SessionWrapupCard sessionId={sessionId} status={s.status} />
            )}

            {s.status !== "cancelled" &&
              !isPastSession &&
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
                    {copy.title}
                  </p>
                );
              })()}
          </div>
        </div>
      </section>

      <section className="mt-4 px-5">
        <div className="rounded-3xl border border-border bg-card/60 p-5 shadow-elegant">
          <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            Session details
          </p>
          <SessionChipsGrouped
            session={s}
            input={{
              ...toSessionChipInput(s),
              is_completed: s.status === "completed",
            }}
          />
        </div>
      </section>

      {s.lat != null && s.lng != null && (
        <section id="session-map" className="mt-4 px-5 scroll-mt-24">
          <PremiumSessionMap
            sessionId={s.id}
            lat={s.lat}
            lng={s.lng}
            title={s.title}
            venueName={s.venue_name}
            venueAddress={s.venue_address}
            sport={s.sports?.name ?? null}
            startAt={s.start_at}
            endAt={s.end_at ?? null}
            playFormat={s.play_format}
            joinedCount={joinedCount}
            capacity={s.capacity}
            isHost={isHost}
            joinsLocked={!!s.joins_locked}
            height={320}
          />
        </section>
      )}

      {s.start_at && (
        <section className="mt-4 px-5">
          <PrayerAwareCallout sessionId={sessionId} isHost={isHost} />
        </section>
      )}

      {s.start_at && !isHost && (
        <section className="mt-4 px-5">
          <PlayerPrayerCard sessionId={sessionId} lat={s.lat ?? null} lng={s.lng ?? null} />
        </section>
      )}

      {isJoinedPlayer && (
        <section className="mt-6 px-5 space-y-4">
          <RsvpCard
            sessionId={sessionId}
            sessionTitle={s.title ?? "this session"}
            whenLabel={s.start_at ? formatSessionRangeLong(s.start_at, s.end_at ?? null) : null}
            startAt={s.start_at ?? null}
            myStatus={(myPart?.rsvp_status as "pending" | "in" | "late" | "out") ?? "pending"}
            myEtaMin={(myPart?.rsvp_eta_min as number | null) ?? null}
            myReconfirmedAt={(myPart as any)?.reconfirmed_at ?? null}
          />

          {/* Pitch sports only — a position pick is meaningless for badminton.
              The squad pill counts ACTIVE seats (joined/attended); a waitlisted
              player may still tag a position (the server keeps it through
              promotion) but must not inflate the shape of the actual squad. */}
          {sportUsesPositions(s.sports?.name ?? null) && (
            <PositionPicker
              value={(myPart as any)?.position ?? null}
              disabled={positionBusy}
              squad={participants
                .filter((p) => p.status === "joined" || p.status === "attended")
                .map((p) => (p as any).position ?? null)}
              onChange={(pos) => savePosition(pos)}
            />
          )}
        </section>
      )}

      {/* Sessions created before the paid-needs-a-QR rule existed can still be
          charging players with nothing to pay to, and no validator will ever
          run on them again. The host is the only one who can fix it, so tell
          the host, on the session, with the fix one tap away. */}
      {isHost && sessionPaymentGap({ fee_cents: s.fee_cents, payment_qr_url: (s as any).payment_qr_url }) === "missing_qr" && (
        <section className="mt-6 px-5">
          <div className="rounded-2xl border border-gold/50 bg-gold/10 p-4">
            <p className="flex items-center gap-2 font-display text-sm font-bold text-gold">
              <ShieldCheck className="h-4 w-4" /> Players can&apos;t pay this session
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-mist">
              It charges {s.currency ?? "MYR"} {((s.fee_cents ?? 0) / 100).toFixed(2)} per player
              but has no DuitNow QR, so everyone who joins is asked for money with nothing to scan.
            </p>
            <button
              onClick={() => {
                setManageFocus("access");
                setManageOpen(true);
              }}
              className="mt-3 rounded-full bg-gold px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
            >
              Add payment QR
            </button>
          </div>
        </section>
      )}

      {isHost && (
        <section className="mt-6 px-5">
          <SessionFullMoment
            sessionId={sessionId}
            maxPlayers={s.capacity ?? null}
            isHost={isHost}
          />
        </section>
      )}

      <section className="mt-6 px-5">
        <YourTeamCallout sessionId={sessionId} meId={me?.id ?? null} />
        <div className="mt-4" />
        <ParticipantsSection
          participants={participants}
          meId={me?.id ?? null}
          isHost={isHost}
          sessionId={sessionId}
        />
        {!isHost && isJoinedPlayer && s.host_id && me?.id && (
          <Link
            to="/sessions/$sessionId/dm/$participantUserId"
            params={{ sessionId, participantUserId: me.id }}
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow/60"
          >
            Message host privately
          </Link>
        )}
      </section>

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
          {s.fee_cents > 0 && (
            <CinematicPaymentStage
              sessionId={sessionId}
              feeLabel={`${(s.fee_cents / 100).toFixed(2)} ${s.currency ?? "MYR"}`}
              paymentQrUrl={(s as any).payment_qr_url ?? null}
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

      {/* Host-only Smart Attendance controls + audit trail */}
      {isHost && s && (
        <section className="mt-6 space-y-3 px-5">
          <HostAttendanceOverview sessionId={sessionId} startAt={s.start_at ?? null} />
          <HostAttendanceSettings
            sessionId={sessionId}
            capacity={s.capacity ?? null}
            initialMinConfirmed={(s as any).min_confirmed ?? null}
            initialAutoRelease={Boolean((s as any).auto_release_unconfirmed)}
          />
          <PrayerContextPanel sessionId={sessionId} />
          <AiConfirmCallsPanel
            sessionId={sessionId}
            initialEnabled={Boolean((s as any).ai_calls_enabled)}
          />
          <RsvpAuditTrail sessionId={sessionId} />
        </section>
      )}

      {/* Host quick-actions: scanner + payments console */}

      {isHost && (
        <section className="mt-6 grid grid-cols-2 gap-3 px-5">
          <button
            type="button"
            onClick={() => setManageOpen(true)}
            className="col-span-2 flex w-full items-center gap-3 rounded-2xl border border-emerald-core/40 bg-gradient-onyx p-4 text-left transition hover:border-emerald-core active:scale-[0.99]"
          >
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-core/15 text-emerald-glow">
              <Settings2 className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                Manage session
              </p>
              <p className="mt-0.5 font-display text-sm font-bold text-pearl">
                Edit, reschedule, lock or cancel
              </p>
              <p className="mt-1 text-[11px] text-mist">
                Squad gets calm, batched updates — no spam.
              </p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-emerald-glow" />
          </button>
          <Link
            to="/sessions/$sessionId/host"
            params={{ sessionId }}
            onClick={openHostOperations}
            aria-busy={hostOpsNavigating}
            className={`col-span-2 flex w-full items-center gap-3 rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4 text-left transition hover:shadow-emerald-soft active:scale-[0.99] ${hostOpsNavigating ? "pointer-events-none opacity-70" : ""}`}
          >
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold">
              {hostOpsNavigating ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <LayoutDashboard className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
                Host Operations
              </p>
              <p className="mt-0.5 font-display text-sm font-bold text-pearl">
                {hostOpsNavigating ? "Opening host dashboard…" : "Open the live host dashboard"}
              </p>
              <p className="mt-1 text-[11px] text-mist">
                Track participants, XP feed, payments & launch live polls.
              </p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-gold" />
          </Link>
          {hostOpsError && (
            <p className="col-span-2 -mt-1 rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] font-semibold text-destructive">
              {hostOpsError}
            </p>
          )}
          <Link
            to="/sessions/$sessionId/scan"
            params={{ sessionId }}
            className="rounded-2xl border border-border bg-gradient-onyx p-4 transition hover:border-emerald-core/60"
          >
            <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
              <QrCode className="h-4 w-4" />
            </div>
            <p className="mt-3 font-display text-sm font-bold text-pearl">Attendance Scanner</p>
            <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
              Scan player QRs
            </p>
          </Link>
          {(s as any).access === "private" && (
            <Link
              to="/sessions/$sessionId/requests"
              params={{ sessionId }}
              className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4 transition hover:border-gold/80"
            >
              <div className="grid h-10 w-10 place-items-center rounded-full bg-gold/15 text-gold">
                <ShieldQuestion className="h-4 w-4" />
              </div>
              <p className="mt-3 font-display text-sm font-bold text-pearl">
                Join Requests Console
              </p>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
                Approve or reject
              </p>
            </Link>
          )}
          {s.fee_cents > 0 && (
            <Link
              to="/sessions/$sessionId/payments"
              params={{ sessionId }}
              className="rounded-2xl border border-border bg-gradient-onyx p-4 transition hover:border-gold/60"
            >
              <div className="grid h-10 w-10 place-items-center rounded-full bg-gold/15 text-gold">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <p className="mt-3 font-display text-sm font-bold text-pearl">Payments Console</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
                Approve receipts
              </p>
            </Link>
          )}
        </section>
      )}

      {isHost && s && (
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
            }}
          />
        </div>
      )}

      {isHost && (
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
      )}
      {isHost && (s as any).access === "private" && (
        <SessionAccessRequestsSection sessionId={sessionId} />
      )}
      {!isHost && <MySessionAccessRequestsSection currentSessionId={sessionId} />}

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

      <section className="mt-6 px-5">
        <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          {isHost ? "Host tools" : isJoinedPlayer ? "Share your vibe" : "Share"}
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
                    Player share · Brotherhood
                  </p>
                  <p className="mt-1 truncate font-display text-base font-bold text-pearl">
                    Drop a premium share poster
                  </p>
                  <p className="mt-0.5 text-[11px] text-mist">
                    Bring brothers in · earn Community Builder XP
                  </p>
                </div>
                <ArrowRight className="h-5 w-5 text-mist transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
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

      <DuaBeforeLeavingModal
        open={showDua}
        onClose={() => setShowDua(false)}
        onConfirm={doJoin}
        loading={acting}
        mode="join"
      />

      <StickyBottomLayout variant="cta" innerClassName="flex gap-2">
        {isPastSession ? (
          (() => {
            // Past / cancelled: hide all join + leave + chat actions. Detail view
            // stays accessible above; the action bar explains why and shows when
            // the session ended (or was scheduled to end, if cancelled).
            const cancelled = s.status === "cancelled";
            const endLabel = formatSessionRangeLong(s.start_at, end ?? s.start_at);
            return (
              <div
                role="status"
                aria-label={cancelled ? "Session cancelled" : "Session ended"}
                className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl border border-border/60 bg-card/60 px-4 py-3 text-center"
              >
                <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl">
                  {cancelled ? "Session cancelled" : "Session ended"}
                </span>
                <span className="text-[11px] text-mist">
                  {cancelled
                    ? `Joining and chat are closed. Originally ${endLabel}.`
                    : `Joining and chat are closed. Ended ${endLabel}.`}
                </span>
              </div>
            );
          })()
        ) : isHost ? (
          <>
            <PremiumButton
              variant="danger"
              size="md"
              onClick={doCancel}
              disabled={acting || s.status === "cancelled"}
              className="flex-1 uppercase tracking-[0.22em]"
            >
              <Trash2 className="h-3.5 w-3.5" /> Cancel
            </PremiumButton>
            <Link to="/sessions/$sessionId/scan" params={{ sessionId }} className="flex-1">
              <PremiumButton
                variant="primary"
                size="md"
                className="w-full uppercase tracking-[0.22em]"
              >
                <ScanLine className="h-3.5 w-3.5" /> SCAN QR
              </PremiumButton>
            </Link>
          </>
        ) : myPart ? (
          <PremiumButton
            variant="ghost"
            size="md"
            onClick={doLeave}
            loading={acting}
            disabled={acting}
            className="flex-1 uppercase tracking-[0.22em]"
          >
            {myPart.status === "waitlist" ? "Leave waitlist" : "Leave session"}
          </PremiumButton>
        ) : (
          (() => {
            const access = evaluateSessionAccess({
              visibility: s.visibility,
              hostId: s.host_id,
              clubId: s.club_id,
              userId: me?.id ?? null,
              isClubMember: accessState?.isClubMember ?? false,
              hasInvite: accessState?.hasInvite ?? false,
            });
            const blocked = !access.allowed && access.reason === "invite_required";
            const needsApproval =
              access.allowed && (s as any).access === "private" && me?.id !== s.host_id;
            const lockCopy = sessionLockCopy(s as any, me?.id === s.host_id ? "host" : "player");
            return (
              <div className="flex flex-1 flex-col gap-1">
                {lockCopy.isBlocked ? (
                  <>
                    <PremiumButton
                      variant="ghost"
                      size="md"
                      disabled
                      className="w-full uppercase tracking-[0.22em]"
                    >
                      <Lock className="h-3.5 w-3.5" /> {lockCopy.badge}
                    </PremiumButton>
                    <span className="text-center text-[11px] text-mist">
                      {lockCopy.description}
                    </span>
                  </>
                ) : blocked ? (
                  <>
                    <PremiumButton
                      variant="ghost"
                      size="md"
                      disabled
                      className="w-full uppercase tracking-[0.22em]"
                    >
                      Invite required
                    </PremiumButton>
                    <a
                      href={`mailto:?subject=${encodeURIComponent("Request to join: " + s.title)}&body=${encodeURIComponent("Hi, could I get an invite to your session?")}`}
                      className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-glow underline-offset-2 hover:underline"
                    >
                      Request access from host
                    </a>
                  </>
                ) : needsApproval ? (
                  <>
                    <AccessTimeline
                      status={(myReqStatus ?? "none") as any}
                      className="mb-1 self-center"
                    />
                    {myReqStatus === "pending" ? (
                      <>
                        <PremiumButton
                          variant="ghost"
                          size="md"
                          onClick={doCancelRequest}
                          loading={acting}
                          disabled={acting}
                          className="w-full uppercase tracking-[0.22em]"
                        >
                          Withdraw request
                        </PremiumButton>
                        <span className="text-center text-[11px] text-mist">
                          Waiting for the host to approve your request…
                        </span>
                      </>
                    ) : myReqStatus === "rejected" ? (
                      <>
                        <PremiumButton
                          variant="ghost"
                          size="md"
                          disabled
                          className="w-full uppercase tracking-[0.22em]"
                        >
                          Request declined
                        </PremiumButton>
                        <span className="text-center text-[11px] text-mist">
                          The host declined your access request.
                        </span>
                      </>
                    ) : (
                      <>
                        <PremiumButton
                          variant="primary"
                          size="md"
                          onClick={doRequestAccess}
                          loading={acting}
                          disabled={acting || s.status === "cancelled"}
                          className="w-full uppercase tracking-[0.22em]"
                        >
                          {myReqStatus === "cancelled" ? "Request again" : "Request access"}
                        </PremiumButton>
                        <span className="text-center text-[11px] text-mist">
                          Private session — the host approves each player.
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <PremiumButton
                      variant="primary"
                      size="md"
                      onClick={() => setShowDua(true)}
                      loading={acting}
                      disabled={acting || s.status === "cancelled"}
                      className="w-full uppercase tracking-[0.22em]"
                    >
                      {directJoinCtaLabel({ acting, full: joinedCount >= s.capacity })}
                    </PremiumButton>
                    {s.fee_cents > 0 && (
                      <span className="text-center text-[11px] text-mist">
                        Join cost: {s.currency} {(s.fee_cents / 100).toFixed(2)} per person
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })()
        )}
      </StickyBottomLayout>
    </div>
  );
}

function Row({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      {icon}
      <span>{children}</span>
    </div>
  );
}

/**
 * KickoffHero — prominent, glanceable kickoff time + live countdown chip.
 * Time hierarchy: bold time (larger), date underneath, timezone suffix, and
 * an honest live countdown ("Starts in 3d 6h" / "Starts in 2h 14m" /
 * "Live now" between start–end / "Ended"). Ticks per-minute in general and
 * per-second during the last minute before kickoff. Reduced-motion safe:
 * no looping animation, just a static premium chip.
 */
function KickoffHero({
  startIso,
  endIso,
}: {
  startIso: string | null | undefined;
  endIso: string | null | undefined;
}) {
  const startMs = startIso ? new Date(startIso).getTime() : NaN;
  const endMs = endIso ? new Date(endIso).getTime() : NaN;
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!Number.isFinite(startMs)) return;
    const tick = () => setNow(Date.now());
    const scheduleNext = (): number => {
      const msToStart = startMs - Date.now();
      // Per-second inside the final minute before kickoff; per-minute otherwise.
      const interval = msToStart > 0 && msToStart <= 60_000 ? 1_000 : 60_000;
      return window.setTimeout(() => {
        tick();
        id = scheduleNext();
      }, interval);
    };
    let id = scheduleNext();
    return () => window.clearTimeout(id);
  }, [startMs]);

  if (!Number.isFinite(startMs)) return null;

  const msToStart = startMs - now;
  const isLive = msToStart <= 0 && (!Number.isFinite(endMs) || now < endMs);
  const isEnded = Number.isFinite(endMs) && now >= endMs;

  let countdownLabel: string;
  let countdownTone: string;
  if (isEnded) {
    countdownLabel = "Ended";
    countdownTone = "border-white/10 bg-white/5 text-mist";
  } else if (isLive) {
    countdownLabel = "Live now";
    countdownTone = "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
  } else {
    countdownLabel = `Starts in ${formatCountdown(msToStart)}`;
    countdownTone = "border-emerald-400/30 bg-emerald-500/10 text-emerald-100";
  }

  const dateLabel = formatDate(startIso ?? null);
  const timeLabel = formatTime(startIso ?? null);
  const timeEndLabel = endIso ? formatTime(endIso) : null;
  const tz = formatTimeZone(startIso ?? null);

  const rangeLabel = timeEndLabel
    ? `${dateLabel} from ${timeLabel} to ${timeEndLabel}${tz ? ` ${tz}` : ""}`
    : `${dateLabel} at ${timeLabel}${tz ? ` ${tz}` : ""}`;

  return (
    <section
      role="group"
      aria-label={`Session kickoff — ${rangeLabel}. ${countdownLabel}.`}
      className="mt-5 rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/10 via-white/[0.02] to-transparent p-4"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-2.5">
          <Clock className="h-5 w-5 text-emerald-200" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200/70">
            Kickoff
          </p>
          <p className="mt-0.5 font-display text-2xl font-bold leading-tight text-pearl sm:text-3xl">
            <time dateTime={startIso ?? undefined}>{timeLabel}</time>
            {timeEndLabel && endIso ? (
              <>
                <span aria-hidden className="text-mist/80">
                  {" "}
                  –{" "}
                </span>
                <time dateTime={endIso} className="text-mist/80">
                  {timeEndLabel}
                </time>
              </>
            ) : null}
          </p>
          <p className="mt-1 text-xs text-mist">
            {dateLabel}
            {tz ? <span className="text-mist"> · {tz}</span> : null}
          </p>
          <p
            role="status"
            aria-live="polite"
            aria-label={`Time until kickoff: ${countdownLabel}`}
            className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${countdownTone}`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${isEnded ? "bg-mist/60" : "bg-emerald-300"}`}
            />
            {countdownLabel}
          </p>
        </div>
      </div>
    </section>
  );
}

function ParticipantsSection({
  participants,
  meId,
  isHost,
  sessionId,
}: {
  participants: any[];
  meId: string | null;
  isHost: boolean;
  sessionId: string;
}) {
  const otherIds = participants
    .map((p) => p.user_id)
    .filter((id): id is string => !!id && id !== meId);
  const { data: mutualMap } = useMutualContext(otherIds);
  const activeRosterParticipants = participants.filter(
    (p) => p.status === "joined" || p.status === "attended",
  );

  // Reliability lookup — host-only, batched, derived from the same DIS signal
  // the canonical reputation engine uses. Read-only chip on each pill.
  const reliabilityFn = useServerFn(getRosterReliability);
  const rosterIds = activeRosterParticipants
    .map((p) => p.user_id)
    .filter((id): id is string => !!id);
  const { data: reliabilityMap } = useQuery({
    queryKey: ["roster-reliability", sessionId, rosterIds.slice().sort().join(",")],
    enabled: isHost && rosterIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const rows = await reliabilityFn({ data: { user_ids: rosterIds.slice(0, 50) } });
      const map = new Map<string, (typeof rows)[number]>();
      for (const r of rows) map.set(r.user_id, r);
      return map;
    },
  });

  // Host-only RSVP buckets — surfaces who's confirmed vs still pending so
  // the host can see roster health without nagging anyone.
  const buckets = participants.reduce(
    (acc, p) => {
      if (p.status !== "joined" && p.status !== "attended") return acc;
      const key = ((p.rsvp_status as string) ?? "pending") as "in" | "late" | "out" | "pending";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    },
    { in: 0, late: 0, out: 0, pending: 0 } as Record<string, number>,
  );

  return (
    <>
      <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
        Participants ({participants.length})
      </h3>
      {isHost && (
        <div
          className="mb-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
          aria-label="RSVP buckets"
        >
          <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-1 text-emerald-300">
            In · {buckets.in}
          </span>
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-amber-300">
            Late · {buckets.late}
          </span>
          <span className="rounded-full border border-border bg-card px-2.5 py-1 text-mist">
            Pending · {buckets.pending}
          </span>
          <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-rose-300">
            Out · {buckets.out}
          </span>
          <ReliabilityLegend />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {participants.map((p) => {
          const isSelf = p.user_id === meId;
          const ctx = !isSelf ? mutualMap?.[p.user_id] : undefined;
          const rel = isHost ? reliabilityMap?.get(p.user_id) : undefined;
          const relTone =
            rel?.bucket === "great"
              ? "border-emerald-core/50 bg-emerald-core/10 text-emerald-300"
              : rel?.bucket === "good"
                ? "border-emerald-core/30 bg-emerald-core/5 text-emerald-200"
                : rel?.bucket === "risk"
                  ? "border-rose-500/50 bg-rose-500/10 text-rose-300"
                  : "border-border bg-card text-mist";
          const pillInner = (
            <>
              <AvatarTier
                userId={p.user_id}
                avatarUrl={p.profiles?.avatar_url ?? null}
                displayName={p.profiles?.display_name ?? null}
                tier={asDisplayTier(p.profiles?.display_tier)}
                size={24}
                noOpen
              />
              <span className="inline-flex items-center gap-0.5 text-[11px] text-pearl">
                {p.profiles?.display_name ?? "Player"}
                {p.profiles?.is_verified ? <VerifiedTick size="xs" /> : null}
              </span>
              {p.status === "waitlist" && (
                <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
                  WAIT
                </span>
              )}
              {p.status === "attended" && (
                <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                  ✓
                </span>
              )}
              {ctx && <MutualContextChip ctx={ctx} />}
              {rel && (
                <span
                  title={`${rel.attended}/${rel.joined} attended in last 60 days${rel.noShows ? ` · ${rel.noShows} no-show${rel.noShows === 1 ? "" : "s"}` : ""}`}
                  className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${relTone}`}
                >
                  {rel.label}
                </span>
              )}
            </>
          );

          const baseClass =
            "flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5";
          if (isHost && !isSelf) {
            return (
              <Link
                key={p.id}
                to="/sessions/$sessionId/dm/$participantUserId"
                params={{ sessionId, participantUserId: p.user_id }}
                className={`${baseClass} transition hover:border-emerald-glow/60`}
                aria-label={`Message ${p.profiles?.display_name ?? "player"}`}
              >
                {pillInner}
              </Link>
            );
          }
          return (
            <div key={p.id} className={baseClass}>
              {pillInner}
            </div>
          );
        })}
      </div>
    </>
  );
}

function ReliabilityLegend() {
  // Accessible popover: Radix handles Esc to close, focus-return to the
  // trigger, focus-trap inside the panel, and aria-expanded/aria-controls
  // wiring. Trigger has an explicit aria-label for screen readers; the
  // panel uses role="dialog" via PopoverContent + an aria-labelledby title.
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Explain the reliability badges"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-mist hover:border-emerald-glow focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
        >
          <HelpCircle className="h-3 w-3" aria-hidden />
          <span>Badges</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-labelledby="reliability-legend-title"
        className="w-72 text-left text-[11px] normal-case tracking-normal text-mist"
      >
        <p id="reliability-legend-title" className="mb-2 font-bold text-pearl">
          Reliability badges
        </p>
        <p className="mb-2">
          Computed from each player's joined-vs-attended rate over the last 60 days (the same DIS
          signal the reputation engine uses).
        </p>
        <ul className="space-y-1.5" aria-label="Badge meanings">
          <li>
            <span className="mr-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
              Always on time
            </span>
            <span className="sr-only">: </span>≥ 90% attended, 0 no-shows
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/5 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-200">
              Reliable
            </span>
            <span className="sr-only">: </span>70–89% attended
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-rose-500/50 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-300">
              N no-shows
            </span>
            <span className="sr-only">: </span>below 70% attended
          </li>
          <li>
            <span className="mr-1.5 rounded-full border border-border bg-card px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-mist">
              New
            </span>
            <span className="sr-only">: </span>fewer than 3 sessions in window
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Admin-only wrapper for the manage-session debug drawer. Renders nothing
 * for non-staff (the useStaffPermissions hook returns isAdmin=false), so
 * there is zero UI impact on regular users.
 */
function AdminManageSessionDebug({ sessionId }: { sessionId: string }) {
  const { isAdmin } = useStaffPermissions();
  // Dev-gated: this drawer surfaces raw event names / JSON / query keys and
  // is a debugging aid only. Never render in the normal founder/staff view;
  // require dev build OR an explicit `?debug=1` URL flag.
  if (!isAdmin) return null;
  if (!isDebugSurfaceVisible()) return null;
  return <ManageSessionDebugDrawer sessionId={sessionId} />;
}
