/**
 * Spec 023 T14 (FR-013, FR-007 item 4): the pick-a-spot join flow and the lineup wiring on the session page.
 *
 * Unit: PickSpotSheet (free join+claim, paid join then claim, failed paid join, SLOT_TAKEN retry, claim-only)
 * and SessionLineupBlock (guest read-only, private counts, "Pick your spot").
 * Page: lineup disabled keeps the old Participants block and the old join path; lineup enabled runs the
 * sheet after the Join step; free join opens "You're in"; paid join reaches the existing payment stage;
 * the host sees "Share lineup" only when the lineup is on.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

const state = vi.hoisted(() => ({
  sessionData: null as any,
  userId: "player-023" as string,
  lineupData: null as any,
  lineupError: false,
  groupUrl: null as string | null,
  myPayment: null as any,
  refetchLineup: vi.fn(),
  invalidatedQueries: [] as any[],
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (_options: any) => ({
    useParams: () => ({ sessionId: "session-023" }),
    useSearch: () => ({}),
  }),
  Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
  notFound: vi.fn(),
  redirect: vi.fn(),
  useNavigate: () => state.navigate,
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {};
  chain.middleware = () => chain;
  chain.inputValidator = () => chain;
  chain.handler = (fn: unknown) => fn;
  return { createMiddleware: () => ({ server: (fn: unknown) => fn }), createServerFn: () => chain, useServerFn: (fn: unknown) => fn };
});

vi.mock("@tanstack/react-query", () => ({
  QueryErrorResetBoundary: ({ children }: { children: (args: { reset: () => void }) => unknown }) => children({ reset: vi.fn() }),
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === "session")
      return { data: state.sessionData, isLoading: false, isError: false, refetch: vi.fn() };
    if (queryKey[0] === "session-lineup")
      return {
        data: state.lineupData,
        isLoading: false,
        isError: state.lineupError,
        refetch: state.refetchLineup,
      };
    if (queryKey[0] === "session-private-links")
      return { data: state.groupUrl, isLoading: false, isError: false, refetch: vi.fn() };
    if (queryKey[0] === "my-payment")
      return { data: state.myPayment, isLoading: false, isError: false, refetch: vi.fn() };
    if (queryKey[0] === "me") return { data: { id: state.userId }, isLoading: false };
    if (queryKey[0] === "session-review-state")
      return { data: { canReview: false, alreadyReviewed: false } };
    return { data: null, isLoading: false, isError: false, refetch: vi.fn() };
  },
  useQueryClient: () => ({
    getQueryData: () => null,
    setQueryData: vi.fn(),
    invalidateQueries: (query: unknown) => {
      state.invalidatedQueries.push(query);
      return Promise.resolve();
    },
  }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: state.userId ? { id: state.userId } : null, authConfirmed: true }),
}));
vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
vi.mock("@/hooks/use-session-motivations", () => ({
  useSessionMotivations: () => ({ motivations: [], loading: false }),
}));
vi.mock("@/hooks/use-session-detail-realtime", () => ({ useSessionDetailRealtime: vi.fn() }));
vi.mock("@/lib/venue-badge-hint", () => ({ useVenueBadgeFallbackHint: vi.fn() }));
vi.mock("@/lib/debug/manage-session-log", () => ({ installManageSessionHydrationProbe: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const channel: any = { on: () => channel, subscribe: () => channel };
  return { supabase: { auth: {}, channel: () => channel, removeChannel: vi.fn() } };
});
vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: vi.fn(),
  safeRemoveChannel: vi.fn(),
  createSafeChannel: () => () => {},
}));
vi.mock("@/lib/sessions.functions", () =>
  Object.fromEntries(
    [
      "cancelSession",
      "cancelSessionAccessRequest",
      "getMySessionAccessRequest",
      "getMySessionAccessState",
      "getSessionDetail",
      "joinSession",
      "leaveSession",
      "markSessionValidationCelebrationSeen",
      "redeemSessionInvite",
      "requestSessionAccess",
      "setMySessionPosition",
    ].map((name) => [name, vi.fn()]),
  ),
);
vi.mock("@/lib/lineup/lineup.functions", () => ({
  getSessionLineup: vi.fn(),
  getPublicSessionLineup: vi.fn(),
  claimLineupSpot: vi.fn(),
  joinAndClaimLineupSpot: vi.fn(),
  // Opt-in split-halves join is imported by PickSpotSheet even when OFF.
  // Missing this export makes Vitest's mock namespace throw before the
  // ordinary free/paid join path can execute.
  joinAndClaimSplitLineupSpot: vi.fn(),
  releaseMyLineupSpot: vi.fn(),
  getSessionPrivateLinks: vi.fn(),
}));
vi.mock("@/lib/session-reviews.functions", () => ({
  getSessionReviewState: vi.fn(),
  submitSessionReview: vi.fn(),
}));
vi.mock("@/lib/payments-flow.functions", () => ({ getMyPayment: vi.fn() }));
vi.mock("@/lib/player-share.functions", () => ({ recordShareReferral: vi.fn() }));
vi.mock("@/lib/share-analytics", () => ({ trackShareEvent: vi.fn() }));
vi.mock("@/lib/review-photos", () => ({ uploadReviewPhotosToGallery: vi.fn() }));
vi.mock("@/lib/venue-badge-analytics", () => ({ trackVenueTrustLineClick: vi.fn() }));
vi.mock("@/lib/session-access", () => ({
  // The route asks the gate whether the viewer may join; access gating itself is
  // covered by session-access.s own tests, so these page tests allow the read.
  evaluateSessionAccess: () => ({ allowed: true, reason: "public" }),
  getJoinStateCopy: () => ({ title: "Join session", tone: "emerald" }),
  isApprovalRequiredError: () => false,
  isPrivateAccessError: () => false,
}));
vi.mock("@/lib/session-access-gate", () => ({ sessionSignInRedirect: () => "/sign-in" }));
// The real join-refusal module is dependency-free, so the page and the sheet use the real codes.
vi.mock("@/lib/squad-composition", () => ({ sportUsesPositions: () => false }));
vi.mock("@/lib/routes", () => ({ APP_ORIGIN: "https://ilwirsports.app" }));
vi.mock("@/lib/format-datetime", () => ({
  formatSessionRangeLong: () => "Sunday · 2:30 pm–4:00 pm",
}));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/lib/friendly-error", () => ({
  friendlyError: () => ({ kind: "unknown", title: "Unavailable", description: "Try again" }),
}));
vi.mock("@/lib/session-query-actor", () => ({
  actorChangedQueryResult: (value: unknown) => value ?? null,
  isActorChangedError: () => false,
  readForSessionActor: (_actor: unknown, read: () => unknown) => read(),
}));
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ has: () => false, isResolved: true, isError: false }),
}));
vi.mock("@/lib/feature-flags", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  useFeatureFlag: () => ({ enabled: false }),
}));
vi.mock("@/lib/bland-calls.functions", () => ({
  getCallReport: vi.fn(() => Promise.resolve({ players: [], allowance: null })),
  setSessionAiCallsEnabled: vi.fn(),
}));
vi.mock("@/lib/bland-call-now.functions", () => ({ callNowForSession: vi.fn() }));

vi.mock("@/components/ReportingErrorBoundary", () => ({
  ReportingErrorBoundary: ({ children }: any) => <>{children}</>,
}));
vi.mock("@/components/sessions/WeatherCompanion", () => ({
  WeatherCompanion: () => <div>Weather</div>,
}));
vi.mock("@/components/sessions/PrayerAwareCallout", () => ({
  PrayerAwareCallout: () => null,
}));
vi.mock("@/components/sessions/PlayerPrayerCard", () => ({ PlayerPrayerCard: () => null }));
vi.mock("@/components/sessions/PrayerContextPanel", () => ({
  PrayerContextPanel: () => <div>Host prayer context</div>,
}));
vi.mock("@/components/sessions/PremiumSessionMap", () => ({
  PremiumSessionMap: () => <div>Venue map</div>,
}));
vi.mock("@/components/reviews/SessionReviewSection", () => ({
  SessionReviewSection: () => <section data-testid="reviews-recap-block">Reviews / recap</section>,
}));
vi.mock("@/components/reviews/SessionReviewList", () => ({
  SessionReviewList: () => null,
}));
vi.mock("@/components/sessions/SessionReviewCard", () => ({ SessionReviewCard: () => null }));
vi.mock("@/components/sessions/SessionDetailParts", () => ({
  SessionDetailRecovery: () => null,
  Row: ({ children }: any) => <div>{children}</div>,
  KickoffHero: () => null,
  ParticipantsSection: () => <div>Participants list</div>,
  AdminManageSessionDebug: () => null,
}));
function nullNamed(name: string) {
  return { [name]: () => null };
}
vi.mock("@/components/sessions/VenueMeta", () => nullNamed("VenueMeta"));
vi.mock("@/components/staff/StaffSessionChip", () => nullNamed("StaffSessionChip"));
vi.mock("@/components/sessions/GoldenBadge", () => nullNamed("GoldenBadge"));
vi.mock("@/components/sessions/RsvpCard", () => nullNamed("RsvpCard"));
vi.mock("@/components/sessions/HostAttendanceSettings", () => nullNamed("HostAttendanceSettings"));
vi.mock("@/components/sessions/HostAttendanceOverview", () => nullNamed("HostAttendanceOverview"));
vi.mock("@/components/sessions/GoldenHeroStrip", () => nullNamed("GoldenHeroStrip"));
vi.mock("@/components/sessions/ClubFixtureHeader", () => nullNamed("ClubFixtureHeader"));
vi.mock("@/components/sessions/RsvpAuditTrail", () => nullNamed("RsvpAuditTrail"));
vi.mock("@/components/sessions/ArenaLiveStrip", () => nullNamed("ArenaLiveStrip"));
vi.mock("@/components/sessions/GoldenStaffToggle", () => nullNamed("GoldenStaffToggle"));
vi.mock("@/components/identity/VerifiedTick", () => nullNamed("VerifiedTick"));
vi.mock("@/components/identity/AvatarTier", () => ({
  AvatarTier: () => null,
  asDisplayTier: (value: unknown) => value,
}));
vi.mock("@/components/sessions/SessionDetailActionBar", () => ({
  SessionDetailActionBar: ({ isPastSession, onJoinIntent, session, joinedCount, myPart }: any) => {
    const full = typeof joinedCount === "number" && joinedCount >= session.capacity;
    return (
      <div>
        {myPart ? (
          <button type="button">
            {myPart.status === "waitlist" ? "Leave waitlist" : "Leave session"}
          </button>
        ) : (
          <button type="button" onClick={() => onJoinIntent?.()}>
            {full ? "Join waitlist" : "Join session"}
          </button>
        )}
        {isPastSession ? "SESSION ENDED" : "SESSION UPCOMING"}
      </div>
    );
  },
}));
vi.mock("@/components/sessions/HostQuickActions", () => nullNamed("HostQuickActions"));
vi.mock("@/components/sessions/CapacityBar", () => nullNamed("CapacityBar"));
vi.mock("@/components/sessions/DuaBeforeLeavingModal", () => ({
  DuaBeforeLeavingModal: ({ open, onConfirm }: any) =>
    open ? (
      <button type="button" onClick={() => onConfirm()}>
        Dua confirm
      </button>
    ) : null,
}));
vi.mock("@/components/sessions/AddPhoneToJoinSheet", () => ({
  AddPhoneToJoinSheet: ({ open, onSavedJoin }: any) =>
    open ? <button type="button" data-testid="complete-phone-to-join" onClick={onSavedJoin}>Save phone and continue</button> : null,
}));
vi.mock("@/components/sessions/SetCategoryToJoinSheet", () => ({
  SetCategoryToJoinSheet: ({ open, onSavedJoin }: any) =>
    open ? <button type="button" data-testid="complete-category-to-join" onClick={onSavedJoin}>Save category and continue</button> : null,
}));
vi.mock("@/components/sessions/ShareSheet", () => nullNamed("ShareSheet"));
vi.mock("@/components/sessions/PlayerShareSheet", () => nullNamed("PlayerShareSheet"));
vi.mock("@/components/sessions/YourTeamCallout", () => ({ __esModule: true, default: () => null }));
vi.mock("@/components/sessions/SessionGrowthMoments", () => nullNamed("SessionFullMoment"));
vi.mock("@/components/sessions/SessionChips", () => ({
  SessionChips: () => null,
  SessionChipsGrouped: () => null,
  toSessionChipInput: () => ({}),
}));
vi.mock("@/components/sessions/PrivacyManagerSheet", () => nullNamed("PrivacyManagerSheet"));
vi.mock("@/components/sessions/ManageSessionSheet", () => nullNamed("ManageSessionSheet"));
vi.mock("@/components/ui/ilwir", () => ({
  PremiumButton: ({ children, onClick, disabled, loading }: any) => (
    <button type="button" onClick={onClick} disabled={disabled || loading}>
      {children}
    </button>
  ),
  PremiumSheet: ({ open, title, children }: any) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
  CompletionScene: () => null,
}));
vi.mock("@/components/sessions/SessionInvitesSection", () => nullNamed("SessionInvitesSection"));
vi.mock("@/components/sessions/SessionAccessRequestsSection", () =>
  nullNamed("SessionAccessRequestsSection"),
);
vi.mock("@/components/sessions/MySessionAccessRequestsSection", () =>
  nullNamed("MySessionAccessRequestsSection"),
);
vi.mock("@/components/sessions/QrAttendancePass", () => nullNamed("QrAttendancePass"));
vi.mock("@/components/sessions/SessionMvpBanner", () => nullNamed("SessionMvpBanner"));
vi.mock("@/components/sessions/CinematicPaymentStage", () => ({
  CinematicPaymentStage: () => <div>Payment stage</div>,
}));
vi.mock("@/components/sessions/AwaitingApprovalCard", () => nullNamed("AwaitingApprovalCard"));
vi.mock("@/components/sessions/ParticipantPaymentThread", () =>
  nullNamed("ParticipantPaymentThread"),
);
vi.mock("@/components/sessions/ApprovalCelebration", () => nullNamed("ApprovalCelebration"));
vi.mock("@/components/sessions/JoinConfirmationScene", () => nullNamed("JoinConfirmationScene"));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => nullNamed("DiamondIcon"));
vi.mock("@/components/RouteErrorFallback", () => nullNamed("RouteErrorFallback"));
vi.mock("@/components/navigation/BackButton", () => nullNamed("BackButton"));
vi.mock("@/components/sessions/SessionWrapupCard", () => nullNamed("SessionWrapupCard"));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

import { PickSpotSheet } from "@/components/lineup/PickSpotSheet";
import { SessionLineupBlock } from "@/components/lineup/SessionLineupBlock";
import { SessionDetailPage } from "@/routes/sessions.$sessionId";
import { track } from "@/lib/analytics";
import {
  claimLineupSpot,
  getPublicSessionLineup,
  releaseMyLineupSpot,
  joinAndClaimLineupSpot,
} from "@/lib/lineup/lineup.functions";
import { joinSession } from "@/lib/sessions.functions";
import { requireAuthClient } from "@/lib/require-auth-client";
import { toast } from "sonner";

const GUIDE_KEY_PREFIX = "ilwir:how-session-works";
const YOURE_IN_KEY_PREFIX = "ilwir:youre-in-shown";

function memberView(over: Record<string, unknown> = {}): any {
  return {
    sessionId: "session-023",
    enabled: true,
    sport: "Futsal",
    format: "5v5",
    teamCount: 2,
    formation: "1-2-1",
    teams: [
      { index: 0, name: "Team Green", color: "green" },
      { index: 1, name: "Team Gold", color: "gold" },
    ],
    positionLimits: { SUB: 2 },
    spots: [],
    mySpot: null,
    canEdit: false,
    ...over,
  };
}

function setSession(overrides: Record<string, unknown> = {}) {
  state.sessionData = {
    session: {
      id: "session-023",
      title: "Futsal Friday",
      host_id: "host-023",
      status: "open",
      access: "public",
      capacity: 10,
      joined_count: 0,
      fee_cents: 0,
      currency: "MYR",
      start_at: "2027-01-01T12:30:00.000Z",
      end_at: "2027-01-01T14:00:00.000Z",
      sports: { name: "Futsal" },
      play_format: "5v5",
      venue_name: "Adidas Futsal Park",
      venue_address: "Ampang",
      lat: 3.139,
      lng: 101.686,
      ...overrides,
    },
    participants: [],
  };
}

beforeAll(() => {
  // jsdom has no scrollIntoView; the paid join scrolls the payment section into view.
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
  state.userId = "player-023";
  state.lineupData = { kind: "member", view: memberView() };
  state.lineupError = false;
  state.groupUrl = null;
  state.myPayment = null;
  state.invalidatedQueries = [];
  setSession();
  try {
    Object.keys(window.sessionStorage)
      .filter((k) => k.startsWith(YOURE_IN_KEY_PREFIX))
      .forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // storage may be unavailable here
  }
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(GUIDE_KEY_PREFIX))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // storage may be unavailable here
  }
});

afterEach(() => cleanup());

function StatefulPicker({ props }: { props: Record<string, any> }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Reopen picker
      </button>
      <PickSpotSheet {...(props as any)} open={open} onOpenChange={setOpen} />
    </>
  );
}

function sheetProps(over: Record<string, unknown> = {}) {
  return {
    open: true,
    onOpenChange: vi.fn(),
    sessionId: "session-023",
    view: memberView(),
    mode: "join" as const,
    isFree: true,
    isSessionFull: false,
    initial: null,
    onJoinPaid: vi.fn(async () => true),
    onProfileRequired: vi.fn(),
    onJoinWaitlist: vi.fn(async () => undefined),
    onDone: vi.fn(),
    onRefresh: vi.fn(),
    ...over,
  };
}

/** Picks the FIXO slot, displayed as Defender, then taps Confirm. */
function pickFixoAndConfirm() {
  fireEvent.click(screen.getByRole("button", { name: "Pick Defender in Team Green" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
}

describe("023 T14 PickSpotSheet", () => {
  it("a full session offers an explicit join-or-waitlist action without asking for a lineup spot", async () => {
    const props = sheetProps({ isSessionFull: true });
    render(<PickSpotSheet {...(props as any)} />);

    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toHaveTextContent(
      /session is full.*join the waitlist/i,
    );
    expect(screen.queryByRole("button", { name: /^Pick / })).toBeNull();
    expect(screen.getByRole("button", { name: /join waitlist/i })).toBeEnabled();
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Pick your spot" })).getByRole("button", {
        name: /join waitlist/i,
      }),
    );

    await waitFor(() => expect(props.onJoinWaitlist).toHaveBeenCalledTimes(1));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
  });

  it("a capacity race that returns NO_FREE_SPOT asks before calling the authoritative join path", async () => {
    vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({
      ok: false,
      code: "NO_FREE_SPOT",
      message: "No place is free right now",
    } as any);
    const props = sheetProps();
    render(<PickSpotSheet {...(props as any)} />);

    pickFixoAndConfirm();

    expect(await screen.findByRole("alert")).toHaveTextContent(/session filled while you were choosing/i);
    expect(screen.getByRole("button", { name: /join waitlist/i })).toBeEnabled();
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    expect(props.onJoinWaitlist).not.toHaveBeenCalled();
    expect(props.onDone).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /join waitlist/i }));

    await waitFor(() => expect(props.onJoinWaitlist).toHaveBeenCalledTimes(1));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("free session: joins and claims in one call, then reports the spot", async () => {
    vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({
      ok: true,
      status: "joined",
      teamIndex: 0,
      slot: "FIXO",
    } as any);
    const props = sheetProps({ isFree: true });
    render(<PickSpotSheet {...(props as any)} />);

    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    pickFixoAndConfirm();

    await waitFor(() =>
      expect(props.onDone).toHaveBeenCalledWith({
        teamIndex: 0,
        slot: "FIXO",
        mode: "join",
        free: true,
      }),
    );
    expect(joinAndClaimLineupSpot).toHaveBeenCalledWith({
      data: { session_id: "session-023", team_index: 0, slot: "FIXO" },
    });
    expect(props.onJoinPaid).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
  });

  it("paid session: runs the existing paid join first, then claims the spot", async () => {
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    const props = sheetProps({ isFree: false });
    render(<PickSpotSheet {...(props as any)} />);

    pickFixoAndConfirm();

    await waitFor(() =>
      expect(props.onDone).toHaveBeenCalledWith({
        teamIndex: 0,
        slot: "FIXO",
        mode: "join",
        free: false,
      }),
    );
    expect(props.onJoinPaid).toHaveBeenCalledTimes(1);
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    const joinOrder = vi.mocked(props.onJoinPaid).mock.invocationCallOrder[0];
    const claimOrder = vi.mocked(claimLineupSpot).mock.invocationCallOrder[0];
    expect(joinOrder).toBeLessThan(claimOrder);
  });

  it("paid session: a failed paid join claims nothing and keeps the sheet open", async () => {
    const props = sheetProps({ isFree: false, onJoinPaid: vi.fn(async () => false) });
    render(<PickSpotSheet {...(props as any)} />);

    pickFixoAndConfirm();

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't join just now");
    expect(claimLineupSpot).not.toHaveBeenCalled();
    expect(props.onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toBeInTheDocument();
  });

  it("paid join can retry a lineup claim after capacity fills and the first spot is taken", async () => {
    vi.mocked(claimLineupSpot)
      .mockResolvedValueOnce({ ok: false, code: "SLOT_TAKEN", message: "Just taken — pick another" } as any)
      .mockResolvedValueOnce({ ok: true, teamIndex: 0, slot: "ALA" } as any);
    const props = sheetProps({ isFree: false });
    const { rerender } = render(<PickSpotSheet {...(props as any)} />);

    pickFixoAndConfirm();

    expect(await screen.findByRole("alert")).toHaveTextContent("Just taken — pick another");
    expect(props.onJoinPaid).toHaveBeenCalledTimes(1);
    expect(claimLineupSpot).toHaveBeenCalledTimes(1);
    expect(props.onRefresh).toHaveBeenCalledTimes(1);

    rerender(<PickSpotSheet {...({ ...props, isSessionFull: true } as any)} />);

    expect(screen.queryByRole("button", { name: /join waitlist/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Pick Defender in Team Green" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pick Left Wing in Team Green" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(props.onDone).toHaveBeenCalledWith({
      teamIndex: 0,
      slot: "ALA",
      mode: "claim",
      free: false,
    }));
    expect(props.onJoinPaid).toHaveBeenCalledTimes(1);
    expect(claimLineupSpot).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: /join waitlist/i })).toBeNull();
  });

  it("an uncertain waitlist request tells the player to check status before retrying", async () => {
    const props = sheetProps({
      isSessionFull: true,
      onJoinWaitlist: vi.fn(async () => {
        throw new Error("network lost after request");
      }),
    });
    render(<PickSpotSheet {...(props as any)} />);

    fireEvent.click(screen.getByRole("button", { name: /join waitlist/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/check.*session status.*before retrying/i);
    expect(screen.queryByText(/nothing changed/i)).toBeNull();
  });

  it("keeps an unconfirmed waitlist warning when the player closes and reopens the sheet", async () => {
    const props = sheetProps({
      isSessionFull: true,
      onJoinWaitlist: vi.fn(async () => {
        throw new Error("network lost after request");
      }),
    });
    render(<StatefulPicker props={props as any} />);

    fireEvent.click(screen.getByRole("button", { name: /join waitlist/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/check.*session status.*before retrying/i);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Pick your spot" })).getByRole("button", {
        name: /close/i,
      }),
    );
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reopen picker" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/check.*session status.*before retrying/i);
    expect(props.onJoinWaitlist).toHaveBeenCalledTimes(1);
  });

  it("SLOT_TAKEN: shows the retry message, keeps the sheet open, and asks for a fresh lineup", async () => {
    vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({
      ok: false,
      code: "SLOT_TAKEN",
      message: "Just taken — pick another",
    } as any);
    const props = sheetProps({ isFree: true });
    render(<PickSpotSheet {...(props as any)} />);

    pickFixoAndConfirm();

    expect(await screen.findByRole("alert")).toHaveTextContent("Just taken — pick another");
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    expect(props.onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toBeInTheDocument();
    // The taken spot is no longer picked, so Confirm waits for a new choice.
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
  });

  it.each([
    ["PHONE_REQUIRED", "phone"],
    ["CATEGORY_RESTRICTED", "category"],
  ])(
    "free join refused with %s: closes the picker, opens the profile sheet and preserves the selected position",
    async (code, requirement) => {
      vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({ ok: false, code, message: "" } as any);
      const props = sheetProps({ isFree: true });
      render(<PickSpotSheet {...(props as any)} />);

      pickFixoAndConfirm();

      await vi.waitFor(() =>
        expect(props.onProfileRequired).toHaveBeenCalledWith(requirement, {
          teamIndex: 0,
          slot: "FIXO",
        }, undefined), // optional halves_selected is omitted in legacy mode
      );
      expect(props.onOpenChange).toHaveBeenCalledWith(false);
      expect(props.onJoinPaid).not.toHaveBeenCalled();
      expect(props.onDone).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["phone_required", "phone"],
    ["category_required", "category"],
  ])(
    "paid join blocked by %s: closes the picker for inline profile recovery without showing generic join error",
    async (outcome, requirement) => {
      const props = sheetProps({
        isFree: false,
        onJoinPaid: vi.fn(async () => outcome),
      });
      render(<PickSpotSheet {...(props as any)} />);

      pickFixoAndConfirm();

      await vi.waitFor(() =>
        expect(props.onProfileRequired).toHaveBeenCalledWith(requirement, {
          teamIndex: 0,
          slot: "FIXO",
        }, undefined), // optional halves_selected is omitted in legacy mode
      );
      expect(props.onOpenChange).toHaveBeenCalledWith(false);
      expect(props.onDone).not.toHaveBeenCalled();
      expect(claimLineupSpot).not.toHaveBeenCalled();
      expect(screen.queryByText("Couldn't join just now. Nothing was held. Try again.")).toBeNull();
    },
  );

  it("claim mode (already joined): claims only and never joins", async () => {
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    const props = sheetProps({ mode: "claim", isFree: false });
    render(<PickSpotSheet {...(props as any)} />);

    pickFixoAndConfirm();

    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    expect(claimLineupSpot).toHaveBeenCalledWith({
      data: { session_id: "session-023", team_index: 0, slot: "FIXO" },
    });
    expect(props.onJoinPaid).not.toHaveBeenCalled();
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
  });
});

describe("023 T14 SessionLineupBlock", () => {
  it("guest sees a read-only pitch with no pick controls, even when canPick is set", () => {
    state.lineupData = {
      kind: "guest",
      view: {
        sessionId: "session-023",
        enabled: true,
        teamCount: 2,
        formation: "1-2-1",
        teams: memberView().teams,
        positionLimits: { SUB: 2 },
        isPublic: true,
        filledByTeam: [1, 0],
        spots: [{ teamIndex: 0, slot: "GK", displayName: "Aisha" }],
      },
    };
    render(<SessionLineupBlock sessionId="session-023" viewerId={null} canPick onPick={vi.fn()} />);

    expect(document.querySelector("[data-lineup-pitch]")).not.toBeNull();
    expect(screen.getAllByText("Aisha").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Pick / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pick your spot" })).toBeNull();
  });

  it("guest on a private session sees team counts only, never names", () => {
    state.lineupData = {
      kind: "guest",
      view: {
        sessionId: "session-023",
        enabled: true,
        teamCount: 2,
        formation: "1-2-1",
        teams: memberView().teams,
        positionLimits: { SUB: 2 },
        isPublic: false,
        filledByTeam: [2, 1],
        spots: null,
      },
    };
    render(<SessionLineupBlock sessionId="session-023" viewerId={null} canPick={false} />);

    expect(screen.getByText("2 joined")).toBeInTheDocument();
    expect(screen.getByText("1 joined")).toBeInTheDocument();
    expect(document.querySelector("[data-lineup-pitch]")).toBeNull();
    expect(screen.queryByText("Aisha")).toBeNull();
  });

  it("a joined player with no spot sees Pick your spot and it calls back", () => {
    const onPickYourSpot = vi.fn();
    render(
      <SessionLineupBlock
        sessionId="session-023"
        viewerId="player-023"
        canPick
        onPick={vi.fn()}
        onPickYourSpot={onPickYourSpot}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Pick your spot" }));
    expect(onPickYourSpot).toHaveBeenCalledTimes(1);
  });
});

describe("023 T14 session page wiring", () => {
  it.each([
    { label: "null", result: null },
    { label: "missing", result: {} },
    { label: "unrecognized", result: { status: "pending", error: null } },
  ])("keeps a $label join response unconfirmed instead of claiming success", async ({ result }) => {
    setSession({ capacity: 1, joined_count: 1 });
    vi.mocked(joinSession).mockResolvedValue(result as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join waitlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Could not confirm whether you joined",
        expect.objectContaining({ description: "Check the session status before retrying." }),
      ),
    );
    expect(joinSession).toHaveBeenCalledTimes(1);
    expect(track).not.toHaveBeenCalledWith("join_success", expect.anything());
    expect(state.invalidatedQueries).toEqual(
      expect.arrayContaining([expect.objectContaining({ queryKey: ["session", "session-023"] })]),
    );
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();
  });

  it("accepts attended as an active join result", async () => {
    setSession({ capacity: 1, joined_count: 1 });
    vi.mocked(joinSession).mockResolvedValue({ status: "attended", error: null } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join waitlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() =>
      expect(track).toHaveBeenCalledWith(
        "join_success",
        expect.objectContaining({ session_id: "session-023", outcome: "free" }),
      ),
    );
    expect(joinSession).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("surfaces an unconfirmed waitlist request through the real page join handler without retrying", async () => {
    let serverMayHaveCommittedWaitlist = false;
    vi.mocked(joinSession).mockImplementation(async () => {
      serverMayHaveCommittedWaitlist = true;
      throw new Error("network lost after request");
    });
    const { rerender } = render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    const dialog = screen.getByRole("dialog", { name: "Pick your spot" });
    setSession({ capacity: 1, joined_count: 1 });
    rerender(<SessionDetailPage />);
    fireEvent.click(within(dialog).getByRole("button", { name: /join waitlist/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/check the session status before retrying/i);
    expect(serverMayHaveCommittedWaitlist).toBe(true);
    expect(joinSession).toHaveBeenCalledTimes(1);
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
    expect(state.invalidatedQueries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ queryKey: ["session", "session-023"] }),
        expect.objectContaining({ queryKey: ["session-lineup", "session-023"] }),
      ]),
    );
    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    { label: "free", fee_cents: 0 },
    { label: "paid", fee_cents: 1500 },
  ])("full $label lineup session uses the authoritative waitlist join without selecting or paying", async ({ fee_cents }) => {
    setSession({ capacity: 1, joined_count: 1, fee_cents });
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "waitlist" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join waitlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() => expect(joinSession).toHaveBeenCalledWith({ data: { id: "session-023" } }));
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
    expect(screen.queryByText("Payment stage")).toBeNull();
  });

  it.each([
    { label: "free", fee_cents: 0 },
    { label: "paid", fee_cents: 1500 },
  ])("capacity fills after opening a $label picker: waits for explicit waitlist action", async ({ fee_cents }) => {
    setSession({ fee_cents });
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "waitlist" } as any);
    const { rerender } = render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toBeInTheDocument();

    setSession({ capacity: 1, joined_count: 1, fee_cents });
    rerender(<SessionDetailPage />);

    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toHaveTextContent(
      /session is full.*join the waitlist/i,
    );
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(joinSession).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Pick your spot" })).getByRole("button", {
        name: /join waitlist/i,
      }),
    );

    await waitFor(() => expect(joinSession).toHaveBeenCalledTimes(1));
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
    expect(screen.queryByText("Payment stage")).toBeNull();
  });

  it("capacity fills before the CTA click: the refreshed waitlist button skips spot picking", async () => {
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "waitlist" } as any);
    const { rerender } = render(<SessionDetailPage />);

    setSession({ capacity: 1, joined_count: 1 });
    rerender(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join waitlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() => expect(joinSession).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
  });

  it("capacity race reported by the atomic RPC offers waitlist only after the player chooses it", async () => {
    vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({
      ok: false,
      code: "NO_FREE_SPOT",
      message: "No place is free right now",
    } as any);
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "waitlist" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    expect(await screen.findByRole("alert")).toHaveTextContent(/session filled while you were choosing/i);
    expect(joinSession).not.toHaveBeenCalled();
    expect(screen.queryByText("Payment stage")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /join waitlist/i }));

    await waitFor(() => expect(joinSession).toHaveBeenCalledTimes(1));
    expect(joinAndClaimLineupSpot).toHaveBeenCalledTimes(1);
    expect(claimLineupSpot).not.toHaveBeenCalled();
    expect(screen.queryByText("Payment stage")).toBeNull();
  });

  it("paid join that becomes waitlisted during confirmation never claims a spot or opens payment", async () => {
    setSession({ fee_cents: 1500 });
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "waitlist" } as any);
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    await waitFor(() => expect(joinSession).toHaveBeenCalledTimes(1));
    expect(claimLineupSpot).not.toHaveBeenCalled();
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();
    expect(screen.queryByText("Payment stage")).toBeNull();
  });

  it("auth expiry while opening the picker never calls lineup RPCs and uses the auth-guarded join function", async () => {
    state.userId = "";
    vi.mocked(joinSession).mockResolvedValue({ status: null, error: "UNAUTHORIZED" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() => expect(joinSession).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
    expect(claimLineupSpot).not.toHaveBeenCalled();
  });

  it("lineup disabled: keeps the Participants block and the old join path, with no sheet", async () => {
    state.lineupData = { kind: "member", view: memberView({ enabled: false }) };
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "joined" } as any);
    render(<SessionDetailPage />);

    expect(screen.getByText("Participants list")).toBeInTheDocument();
    expect(document.querySelector("[data-session-lineup]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() => expect(joinSession).toHaveBeenCalledWith({ data: { id: "session-023" } }));
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
  });

  it("lineup missing (no data): the Participants block and the old join path stay as before", async () => {
    state.lineupData = null;
    vi.mocked(joinSession).mockResolvedValue({ ok: true, status: "joined" } as any);
    render(<SessionDetailPage />);

    expect(screen.getByText("Participants list")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    await waitFor(() => expect(joinSession).toHaveBeenCalled());
    expect(screen.queryByRole("dialog", { name: "Pick your spot" })).toBeNull();
  });

  it("lineup enabled, free: Join then Dua then the sheet; Confirm opens You're in", async () => {
    vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({
      ok: true,
      status: "joined",
      teamIndex: 0,
      slot: "FIXO",
    } as any);
    render(<SessionDetailPage />);

    expect(screen.queryByText("Participants list")).toBeNull();
    expect(document.querySelector("[data-session-lineup]")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    expect(screen.getByRole("dialog", { name: "Pick your spot" })).toBeInTheDocument();
    expect(joinSession).not.toHaveBeenCalled();

    pickFixoAndConfirm();

    expect(await screen.findByText("You're in")).toBeInTheDocument();
    expect(joinAndClaimLineupSpot).toHaveBeenCalledWith({
      data: { session_id: "session-023", team_index: 0, slot: "FIXO" },
    });
    expect(screen.getByText(/Confirmed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share to WhatsApp" })).toBeInTheDocument();
    // No group link saved, so the group button stays hidden.
    expect(screen.queryByRole("link", { name: "Open the group" })).toBeNull();
  });

  it("lineup enabled, free, with a saved WhatsApp group: Open the group appears", async () => {
    state.groupUrl = "https://chat.whatsapp.com/AbCdEfGhIjKl";
    vi.mocked(joinAndClaimLineupSpot).mockResolvedValue({
      ok: true,
      status: "joined",
      teamIndex: 0,
      slot: "FIXO",
    } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    expect(await screen.findByRole("link", { name: "Open the group" })).toHaveAttribute("href", state.groupUrl);
  });

  it("lineup enabled, paid: after Confirm the existing paid join runs and the payment stage opens", async () => {
    setSession({ fee_cents: 1500 });
    vi.mocked(joinSession).mockImplementation(async () => {
      // The server adds the participant row; the page reads it on its next render.
      state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
      return { ok: true, status: "joined" } as any;
    });
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    expect(await screen.findByText("Payment stage")).toBeInTheDocument();
    expect(joinSession).toHaveBeenCalledWith({ data: { id: "session-023" } });
    await waitFor(() =>
      expect(claimLineupSpot).toHaveBeenCalledWith({
        data: { session_id: "session-023", team_index: 0, slot: "FIXO" },
      }),
    );
    expect(joinAndClaimLineupSpot).not.toHaveBeenCalled();
  });

  it("033: new free player completes phone and restricted category inline, preserving the chosen slot", async () => {
    vi.mocked(joinAndClaimLineupSpot)
      .mockResolvedValueOnce({ ok: false, code: "PHONE_REQUIRED" } as any)
      .mockResolvedValueOnce({ ok: false, code: "CATEGORY_RESTRICTED" } as any)
      .mockResolvedValueOnce({ ok: true, status: "joined", teamIndex: 0, slot: "FIXO" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    fireEvent.click(await screen.findByTestId("complete-phone-to-join"));
    fireEvent.click(await screen.findByTestId("complete-category-to-join"));

    expect(await screen.findByText("You're in")).toBeInTheDocument();
    expect(joinAndClaimLineupSpot).toHaveBeenCalledTimes(3);
    expect(joinAndClaimLineupSpot).toHaveBeenNthCalledWith(
      3,
      { data: { session_id: "session-023", team_index: 0, slot: "FIXO" } },
    );
    expect(joinSession).not.toHaveBeenCalled();
    expect(screen.queryByTestId("session-payment-choice")).toBeNull();
  });

  it("033: new paid player completes phone then category and sees payment choices after the spot is claimed", async () => {
    setSession({ fee_cents: 1500 });
    vi.mocked(joinSession)
      .mockResolvedValueOnce({ error: "PHONE_REQUIRED" } as any)
      .mockResolvedValueOnce({ error: "CATEGORY_RESTRICTED" } as any)
      .mockResolvedValueOnce({ ok: true, status: "joined" } as any);
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    fireEvent.click(await screen.findByTestId("complete-phone-to-join"));
    fireEvent.click(await screen.findByTestId("complete-category-to-join"));

    expect(await screen.findByTestId("session-payment-choice")).toBeInTheDocument();
    expect(joinSession).toHaveBeenCalledTimes(3);
    expect(claimLineupSpot).toHaveBeenCalledTimes(1);
    expect(claimLineupSpot).toHaveBeenCalledWith({
      data: { session_id: "session-023", team_index: 0, slot: "FIXO" },
    });
    expect(screen.queryByText("Couldn't join just now. Nothing was held. Try again.")).toBeNull();
  });

  it("033: ordinary signed-in player can share lineup from directly beside the pitch", () => {
    render(<SessionDetailPage />);
    expect(screen.getByTestId("lineup-share-cta")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share lineup" })).toBeInTheDocument();
  });

  it("host sees Share lineup only when the lineup is enabled", () => {
    state.userId = "host-023";
    render(<SessionDetailPage />);
    expect(screen.getByRole("button", { name: "Share lineup" })).toBeInTheDocument();

    cleanup();
    state.lineupData = { kind: "member", view: memberView({ enabled: false }) };
    render(<SessionDetailPage />);
    expect(screen.queryByRole("button", { name: "Share lineup" })).toBeNull();
  });
});

// FR-013 paid path: "You're in" opens once the receipt is uploaded and the AI check has run.
const passedReceipt = {
  id: "pay-023",
  status: "pending",
  receipt_path: "receipts/player-023.jpg",
  receipt_ocr_status: "done",
  receipt_flags: {
    suspicious: false,
    amount_mismatch: false,
    looks_ai_generated: false,
    tamper_suspected: false,
    low_confidence: false,
  },
  manual_review_status: "needs_review",
};

/** A paid session where the viewer already holds spot FIXO on Team Green and is joined. */
function joinedPaidSession() {
  setSession({ fee_cents: 1500 });
  state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
  state.lineupData = {
    kind: "member",
    view: memberView({
      spots: [{ teamIndex: 0, slot: "FIXO", userId: "player-023", displayName: "Dua", tick: null }],
    }),
  };
}

describe("023 FR-013 / R204 paid confirmation and WhatsApp share order", () => {
  it("pending host approval never auto-covers the payment stage with a success dialog", () => {
    joinedPaidSession();
    state.myPayment = passedReceipt;
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    expect(screen.getByTestId("lineup-share-cta")).toBeInTheDocument();
    expect(screen.getByTestId("lineup-share-cta")).toHaveTextContent(
      "payment is not yet approved",
    );
  });

  it("approved payment allows manual sharing without stacking success dialogs", () => {
    joinedPaidSession();
    state.myPayment = { ...passedReceipt, status: "approved", manual_review_status: "reviewed" };
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    expect(screen.getByTestId("lineup-share-cta")).toBeInTheDocument();
    expect(screen.getByTestId("lineup-share-cta")).not.toHaveTextContent(
      "payment is not yet approved",
    );
  });

  it("a reserved paid spot with no receipt never shows a false success", () => {
    joinedPaidSession();
    state.myPayment = { ...passedReceipt, receipt_path: null, receipt_ocr_status: "idle" };
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    expect(screen.getByTestId("lineup-share-cta")).toBeInTheDocument();
  });

  it("flagged receipts remain under review with optional manual share only", () => {
    joinedPaidSession();
    state.myPayment = {
      ...passedReceipt,
      receipt_flags: { ...passedReceipt.receipt_flags, amount_mismatch: true, suspicious: true },
    };
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    expect(screen.getByTestId("lineup-share-cta")).toHaveTextContent(
      "payment is not yet approved",
    );
  });

  it("failed receipt OCR cannot trigger a paid success overlay", () => {
    joinedPaidSession();
    state.myPayment = { ...passedReceipt, receipt_ocr_status: "failed", receipt_flags: null };
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    expect(screen.getByTestId("lineup-share-cta")).toBeInTheDocument();
  });

  it("pay at venue remains pending: no WhatsApp overlay over host DuitNow QR", () => {
    joinedPaidSession();
    state.myPayment = { ...passedReceipt, method: "venue", receipt_path: null, receipt_ocr_status: "idle" };
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    expect(screen.getByTestId("lineup-share-cta")).toBeInTheDocument();
    expect(screen.getByTestId("lineup-share-cta")).toHaveTextContent(
      "payment is not yet approved",
    );
  });

  it("paid join with no receipt opens payment choices after the position is confirmed", async () => {
    setSession({ fee_cents: 1500 });
    vi.mocked(joinSession).mockImplementation(async () => {
      state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
      return { ok: true, status: "joined" } as any;
    });
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    render(<SessionDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Join session" }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));
    pickFixoAndConfirm();

    expect(await screen.findByTestId("session-payment-choice")).toBeInTheDocument();
    expect(screen.getByText("Choose how to pay")).toBeInTheDocument();
    expect(screen.getByText("Payment stage")).toBeInTheDocument();
    expect(screen.queryByText("You're in")).toBeNull();
  });

  it("pending paid state never reopens an auto-popup on rerender or fresh mount", () => {
    joinedPaidSession();
    state.myPayment = passedReceipt;
    const { rerender } = render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    rerender(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
    cleanup();
    render(<SessionDetailPage />);
    expect(screen.queryByText("You're in")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 023 LINEUP-PREMIUM: tap my own spot to release or move; tap an empty spot, confirm, claim.
// ---------------------------------------------------------------------------
describe("023 LINEUP-PREMIUM: my spot actions and the take-spot confirm", () => {
  function heldMemberView(): any {
    return memberView({
      spots: [
        {
          teamIndex: 0,
          slot: "GK",
          userId: "player-023",
          displayName: "Me",
          tick: null,
          avatarUrl: null,
          tier: "free",
        },
      ],
      mySpot: { teamIndex: 0, slot: "GK" },
    });
  }

  it("tap my spot → Release spot calls releaseMyLineupSpot with the session and refetches", async () => {
    vi.mocked(releaseMyLineupSpot).mockResolvedValue({ ok: true, released: true } as any);
    state.lineupData = { kind: "member", view: heldMemberView() };
    render(<SessionLineupBlock sessionId="session-023" viewerId="player-023" canPick={false} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Your spot: Goalkeeper in Team Green. Tap for options." }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Release spot" }));

    await waitFor(() =>
      expect(releaseMyLineupSpot).toHaveBeenCalledWith({ data: { session_id: "session-023" } }),
    );
    await waitFor(() => expect(state.refetchLineup).toHaveBeenCalled());
  });

  it("a refused release keeps the spot and shows the plain message", async () => {
    vi.mocked(releaseMyLineupSpot).mockResolvedValue({
      ok: false,
      code: "SESSION_ENDED",
      message: "This session has ended",
    } as any);
    state.lineupData = { kind: "member", view: heldMemberView() };
    render(<SessionLineupBlock sessionId="session-023" viewerId="player-023" canPick={false} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Your spot: Goalkeeper in Team Green. Tap for options." }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Release spot" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This session has ended");
    expect(state.refetchLineup).not.toHaveBeenCalled();
  });

  it("tap my spot → Move to another spot closes the actions and opens the picker, releasing nothing", async () => {
    const onPickYourSpot = vi.fn();
    state.lineupData = { kind: "member", view: heldMemberView() };
    render(
      <SessionLineupBlock
        sessionId="session-023"
        viewerId="player-023"
        canPick={false}
        onPickYourSpot={onPickYourSpot}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Your spot: Goalkeeper in Team Green. Tap for options." }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Move to another spot" }));

    expect(onPickYourSpot).toHaveBeenCalledTimes(1);
    expect(releaseMyLineupSpot).not.toHaveBeenCalled();
  });

  it("tap an empty spot → Take confirm sheet → Confirm claims that spot", async () => {
    vi.mocked(claimLineupSpot).mockResolvedValue({ ok: true, teamIndex: 0, slot: "FIXO" } as any);
    const props = sheetProps({ mode: "claim", isFree: true, initial: { teamIndex: 0, slot: "FIXO" } });
    render(<PickSpotSheet {...(props as any)} />);

    expect(screen.getByText("Take Defender?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(claimLineupSpot).toHaveBeenCalledWith({
        data: { session_id: "session-023", team_index: 0, slot: "FIXO" },
      }),
    );
  });
});

describe("R206 recurring public session ID-only guest join recovery", () => {
  it("returns a guest to sign-in with the original session after the intention dialog, without creating a join", async () => {
    // Reproduces the live /sessions/<uuid> fallback used by recurring sessions
    // whose public slug is null. Guest must not reach the join RPC or a dead end.
    state.userId = "";
    state.lineupData = null;
    setSession({ fee_cents: 500 });
    vi.mocked(requireAuthClient).mockRejectedValue(new Error("authentication required"));

    render(<SessionDetailPage />);
    fireEvent.click(screen.getByRole("button", { name: /^Join session$/i }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith({
      to: "/login",
      search: { redirect: "/sign-in" },
    }));
    expect(requireAuthClient).toHaveBeenCalledWith({ from: "/sign-in" });
    expect(joinSession).not.toHaveBeenCalled();
  });

  it("keeps an already authenticated player's standard join path unchanged", async () => {
    state.userId = "player-023";
    state.lineupData = null;
    vi.mocked(joinSession).mockResolvedValue({ status: "joined" } as any);
    render(<SessionDetailPage />);
    fireEvent.click(screen.getByRole("button", { name: /^Join session$/i }));
    fireEvent.click(screen.getByRole("button", { name: "Dua confirm" }));

    await waitFor(() => expect(joinSession).toHaveBeenCalled());
    expect(requireAuthClient).not.toHaveBeenCalled();
    expect(state.navigate).not.toHaveBeenCalled();
  });
});
