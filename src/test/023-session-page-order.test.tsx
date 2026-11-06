import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sessionData: null as any,
  userId: "host-023",
  aiCallsEnabled: false,
  invalidate: vi.fn(),
  reviewState: {
    canReview: false,
    alreadyReviewed: false,
    isHost: true,
  } as {
    canReview: boolean;
    alreadyReviewed: boolean;
    isHost: boolean;
    viewerMembership?: "joined" | "attended" | "waitlist" | "guest" | null;
    hostReviewProgress?: { joinedCount: number; reviewedCount: number } | null;
  },
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (_options: any) => ({
    useParams: () => ({ sessionId: "session-023" }),
    useSearch: () => ({}),
  }),
  Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
  notFound: vi.fn(),
  redirect: vi.fn(),
  useNavigate: () => vi.fn(),
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {};
  chain.middleware = () => chain;
  chain.inputValidator = () => chain;
  chain.handler = (fn: unknown) => fn;
  chain.client = () => chain;
  chain.server = () => chain;
  const createMiddleware = () => chain;
  return { createServerFn: () => chain, useServerFn: (fn: unknown) => fn, createMiddleware };
});

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === "session")
      return { data: state.sessionData, isLoading: false, isError: false, refetch: vi.fn() };
    if (queryKey[0] === "me") return { data: { id: state.userId }, isLoading: false };
    if (queryKey[0] === "session-review-state") return { data: state.reviewState };
    return { data: null, isLoading: false, isError: false, refetch: vi.fn() };
  },
  useQueryClient: () => ({
    getQueryData: () => null,
    setQueryData: vi.fn(),
    invalidateQueries: state.invalidate,
  }),
  // QueryErrorBoundary (used by the venue/prayer surface) needs this render-prop
  // wrapper; provide a no-op reset so the boundary stays transparent in tests.
  QueryErrorResetBoundary: ({ children }: any) => children({ reset: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: state.userId }, authConfirmed: true }),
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
vi.mock("@/lib/sessions/join-refusal", () => ({
  isJoinRefusalCode: () => false,
  JOIN_REFUSAL_I18N_KEY: "",
}));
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

// The AI panel is the REAL component (R3). Only its dependencies are stubbed.
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ has: () => false, isResolved: true, isError: false }),
}));
vi.mock("@/lib/feature-flags", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  useFeatureFlag: () => ({ enabled: state.aiCallsEnabled }),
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
  WeatherCompanion: () => <div>Hour-by-hour &amp; nowcast</div>,
}));
vi.mock("@/components/sessions/PrayerAwareCallout", () => ({
  PrayerAwareCallout: () => <div>Prayer reminders begin closer to kickoff.</div>,
}));
vi.mock("@/components/sessions/PlayerPrayerCard", () => ({
  PlayerPrayerCard: () => <div>Player prayer card</div>,
}));
vi.mock("@/components/sessions/PrayerContextPanel", () => ({
  PrayerContextPanel: () => <div>Host prayer context</div>,
}));
vi.mock("@/components/sessions/PremiumSessionMap", () => ({
  PremiumSessionMap: () => <div data-testid="session-map">Venue map</div>,
}));
vi.mock("@/components/reviews/SessionReviewSection", () => ({
  SessionReviewSection: () => <section data-testid="reviews-recap-block">Reviews / recap</section>,
}));
vi.mock("@/components/reviews/SessionReviewList", () => ({
  SessionReviewList: () => <section aria-label="Session reviews">No public reviews yet.</section>,
}));
vi.mock("@/components/sessions/SessionReviewCard", () => ({
  SessionReviewCard: () => <div data-testid="session-review-card">Review card</div>,
}));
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
  SessionDetailActionBar: ({ isPastSession }: any) => (
    <div>{isPastSession ? "SESSION ENDED" : "SESSION UPCOMING"}</div>
  ),
}));
vi.mock("@/components/sessions/HostQuickActions", () => nullNamed("HostQuickActions"));
vi.mock("@/components/sessions/CapacityBar", () => nullNamed("CapacityBar"));
vi.mock("@/components/sessions/DuaBeforeLeavingModal", () => nullNamed("DuaBeforeLeavingModal"));
vi.mock("@/components/sessions/AddPhoneToJoinSheet", () => nullNamed("AddPhoneToJoinSheet"));
vi.mock("@/components/sessions/SetCategoryToJoinSheet", () => nullNamed("SetCategoryToJoinSheet"));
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
  PremiumButton: ({ children }: any) => <button>{children}</button>,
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
vi.mock("@/components/sessions/CinematicPaymentStage", () => nullNamed("CinematicPaymentStage"));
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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SessionDetailPage } from "@/routes/sessions.$sessionId";

const GUIDE_KEY_PREFIX = "ilwir:how-session-works";

function setSession(overrides: Record<string, unknown> = {}) {
  state.sessionData = {
    session: {
      id: "session-023",
      title: "Sunday Football",
      host_id: "host-023",
      status: "open",
      access: "public",
      capacity: 20,
      joined_count: 2,
      fee_cents: 0,
      currency: "MYR",
      start_at: "2027-01-01T14:30:00.000Z",
      end_at: "2027-01-01T16:00:00.000Z",
      sports: { name: "Football" },
      venue_name: "Adidas Football Park",
      venue_address: "Ampang",
      lat: 3.139,
      lng: 101.686,
      ...overrides,
    },
    participants: [],
  };
}

function sectionOrder(): (string | null)[] {
  return Array.from(document.querySelectorAll("[data-session-section]")).map((el) =>
    el.getAttribute("data-session-section"),
  );
}

beforeEach(() => {
  state.userId = "host-023";
  state.aiCallsEnabled = false;
  state.reviewState = { canReview: false, alreadyReviewed: false, isHost: true };
  setSession();
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(GUIDE_KEY_PREFIX) || k.startsWith("ilwir:review-nudge:"))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // storage may be unavailable in this environment
  }
});

afterEach(() => cleanup());

describe("Spec 023 FR-007 session page order", () => {
  it("orders the player view: hero, guide, participants, matchday, reviews", async () => {
    state.userId = "player-023";
    setSession();
    state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
    render(<SessionDetailPage />);

    await screen.findByText("SESSION UPCOMING");
    expect(sectionOrder()).toEqual(["hero", "how-it-works", "participants", "matchday", "reviews"]);
  });

  it("hides host tools for a player", async () => {
    state.userId = "player-023";
    setSession();
    state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
    render(<SessionDetailPage />);

    await screen.findByText("SESSION UPCOMING");
    expect(document.querySelector('[data-session-section="host-tools"]')).toBeNull();
    expect(screen.queryByText("Host prayer context")).not.toBeInTheDocument();
  });

  it("shows host tools for the host, after reviews", async () => {
    render(<SessionDetailPage />);

    await screen.findByText("SESSION UPCOMING");
    expect(sectionOrder()).toEqual([
      "hero",
      "how-it-works",
      "participants",
      "matchday",
      "reviews",
      "host-tools",
    ]);
    expect(screen.getByText("Host prayer context")).toBeInTheDocument();
  });

  it("shows the guide the first time and hides it after dismiss", async () => {
    state.userId = "player-023";
    setSession();
    const first = render(<SessionDetailPage />);

    expect(await screen.findByText("How this session works")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /hide this guide/i }));
    await waitFor(() =>
      expect(screen.queryByText("How this session works")).not.toBeInTheDocument(),
    );
    first.unmount();

    render(<SessionDetailPage />);
    await screen.findByText("SESSION UPCOMING");
    expect(screen.queryByText("How this session works")).not.toBeInTheDocument();
  });

  it("does not render the AI Confirm Calls coming-soon card on an upcoming session while the feature is off (R3)", async () => {
    state.aiCallsEnabled = false;
    render(<SessionDetailPage />);

    await screen.findByText("SESSION UPCOMING");
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/AI Confirm Calls/)).not.toBeInTheDocument();
  });

  it("shows the AI Confirm Calls panel once the feature is enabled (R3 positive control)", async () => {
    state.aiCallsEnabled = true;
    render(<SessionDetailPage />);

    expect(await screen.findByText(/AI Confirm Calls/)).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
  });

  it("keeps matchday info collapsed by default and toggles it open", async () => {
    render(<SessionDetailPage />);

    const toggle = await screen.findByRole("button", { name: /matchday info/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("refreshes review cards and eligibility at end and after inclusive close", () => {
    vi.useFakeTimers();
    try {
      const now = Date.parse("2027-01-01T15:59:59.000Z");
      vi.setSystemTime(now);
      setSession({ status: "scheduled", end_at: new Date(now + 1000).toISOString() });
      state.invalidate.mockClear();
      render(<SessionDetailPage />);
      expect(document.querySelector('[data-review-nudge="heads-up"]')).not.toBeNull();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(document.querySelector('[data-review-nudge="host-share"]')).not.toBeNull();
      expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["session-review-state", "session-023", "host-023"] });
      act(() => { vi.advanceTimersByTime(14 * 86400000); });
      expect(document.querySelector('[data-review-nudge="host-share"]')).not.toBeNull();
      act(() => { vi.advanceTimersByTime(1); });
      expect(document.querySelector('[data-review-nudge="host-share"]')).toBeNull();
    } finally { cleanup(); vi.useRealTimers(); }
  });

  it("refreshes the player's eligibility at the opening boundary and removes the CTA after close", () => {
    vi.useFakeTimers();
    try {
      const now = Date.parse("2027-01-01T15:59:59.000Z");
      vi.setSystemTime(now);
      state.userId = "player-023";
      state.reviewState = { canReview: false, alreadyReviewed: false, isHost: false, viewerMembership: "joined" } as any;
      state.invalidate.mockImplementation(() => { state.reviewState = { ...state.reviewState, canReview: true }; });
      setSession({ status: "scheduled", end_at: new Date(now + 1000).toISOString() });
      state.sessionData.participants = [];
      render(<SessionDetailPage />);
      expect(document.querySelector('[data-review-nudge="heads-up"]')).not.toBeNull();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(document.querySelector('[data-review-nudge="player-cta"]')).not.toBeNull();
      expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["session-review-state", "session-023", "player-023"] });
      act(() => { vi.advanceTimersByTime(14 * 86400000 + 1); });
      expect(document.querySelector('[data-review-nudge="player-cta"]')).toBeNull();
    } finally { cleanup(); state.invalidate.mockReset(); vi.useRealTimers(); }
  });

  it("shows the player heads-up from viewer membership even when the roster failed", () => {
    state.userId = "player-023";
    state.reviewState = { canReview: false, alreadyReviewed: false, isHost: false, viewerMembership: "joined" } as any;
    setSession({ status: "scheduled", end_at: new Date(Date.now() + 60000).toISOString() });
    state.sessionData.participants = [];
    render(<SessionDetailPage />);
    expect(document.querySelector('[data-review-nudge="heads-up"][data-audience="player"]')).not.toBeNull();
  });

  it("shows host heads-up before the end above the existing review card", async () => {
    const startsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    setSession({ status: "scheduled", start_at: startsAt, end_at: new Date(Date.parse(startsAt) + 90 * 60 * 1000).toISOString() });
    render(<SessionDetailPage />);

    const nudge = await screen.findByRole("region", { name: /your review link arrives after the session/i });
    expect(nudge.getAttribute("data-review-nudge")).toBe("heads-up");
    expect(nudge.getAttribute("data-audience")).toBe("host");
    const reviewSection = document.querySelector('[data-session-section="reviews"]')!;
    const stack = reviewSection.querySelector("[data-review-nudge-stack]")!;
    const reviewCard = reviewSection.querySelector('[data-testid="session-review-card"]')!;
    expect(Boolean(stack.compareDocumentPosition(reviewCard) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("shows the player heads-up only for a joined seat before the end", async () => {
    state.userId = "player-023";
    state.reviewState = { canReview: false, alreadyReviewed: false, isHost: false, viewerMembership: "joined" } as any;
    const startsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    setSession({ status: "scheduled", start_at: startsAt, end_at: new Date(Date.parse(startsAt) + 90 * 60 * 1000).toISOString() });
    state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
    render(<SessionDetailPage />);

    const nudge = await screen.findByRole("region", { name: /you can review this session after it ends/i });
    expect(nudge.getAttribute("data-audience")).toBe("player");
  });

  it("shows host share after the end and keeps the existing review card", async () => {
    setSession({ status: "completed", start_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), end_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
    render(<SessionDetailPage />);

    await screen.findByText("SESSION ENDED");
    expect(document.querySelector('[data-review-nudge="host-share"]')).not.toBeNull();
    const reviewSection = document.querySelector('[data-session-section="reviews"]')!;
    const stack = reviewSection.querySelector("[data-review-nudge-stack]")!;
    const reviewCard = reviewSection.querySelector('[data-testid="session-review-card"]')!;
    expect(Boolean(stack.compareDocumentPosition(reviewCard) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("shows the authoritative host review progress supplied by the server", async () => {
    state.reviewState = {
      canReview: false,
      alreadyReviewed: false,
      isHost: true,
      hostReviewProgress: { joinedCount: 2, reviewedCount: 1 },
    };
    setSession({ status: "completed", end_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
    render(<SessionDetailPage />);

    expect(await screen.findByText("1 of 2 players reviewed")).toBeInTheDocument();
  });

  it("shows a joined non-reviewer CTA after the end, but not for waitlist", async () => {
    state.userId = "player-023";
    state.reviewState = { canReview: true, alreadyReviewed: false, isHost: false, viewerMembership: "joined" } as any;
    const endAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    setSession({ status: "completed", start_at: new Date(Date.parse(endAt) - 90 * 60 * 1000).toISOString(), end_at: endAt });
    state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
    const view = render(<SessionDetailPage />);
    await screen.findByText("SESSION ENDED");
    expect(document.querySelector('[data-review-nudge="player-cta"]')).not.toBeNull();
    view.unmount();

    state.sessionData.participants = [{ user_id: "player-023", status: "waitlist" }];
    state.reviewState = { canReview: false, alreadyReviewed: false, isHost: false, viewerMembership: "waitlist" } as any;
    render(<SessionDetailPage />);
    await screen.findByText("SESSION ENDED");
    expect(document.querySelector('[data-review-nudge="player-cta"]')).toBeNull();
  });
});
