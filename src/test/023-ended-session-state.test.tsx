import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ sessionData: null as any, userId: "host-023" }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (_options: any) => ({ useParams: () => ({ sessionId: "session-023" }), useSearch: () => ({}) }),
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
    if (queryKey[0] === "session") return { data: state.sessionData, isLoading: false, isError: false, refetch: vi.fn() };
    if (queryKey[0] === "me") return { data: { id: state.userId }, isLoading: false };
    if (queryKey[0] === "session-review-state") return { data: { canReview: false, alreadyReviewed: false } };
    return { data: null, isLoading: false, isError: false, refetch: vi.fn() };
  },
  useQueryClient: () => ({ getQueryData: () => null, setQueryData: vi.fn(), invalidateQueries: vi.fn() }),
  QueryErrorResetBoundary: ({ children }: any) => children({ reset: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: state.userId }, authConfirmed: true }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-session-motivations", () => ({ useSessionMotivations: () => ({ motivations: [], loading: false }) }));
vi.mock("@/hooks/use-session-detail-realtime", () => ({ useSessionDetailRealtime: vi.fn() }));
vi.mock("@/lib/venue-badge-hint", () => ({ useVenueBadgeFallbackHint: vi.fn() }));
vi.mock("@/lib/debug/manage-session-log", () => ({ installManageSessionHydrationProbe: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const channel: any = { on: () => channel, subscribe: () => channel };
  return { supabase: { auth: {}, channel: () => channel, removeChannel: vi.fn() } };
});
vi.mock("@/integrations/supabase/safe-channel", () => ({ safeSubscribe: vi.fn(), safeRemoveChannel: vi.fn() }));
vi.mock("@/lib/sessions.functions", () => Object.fromEntries([
  "cancelSession", "cancelSessionAccessRequest", "getMySessionAccessRequest", "getMySessionAccessState",
  "getSessionDetail", "joinSession", "leaveSession", "markSessionValidationCelebrationSeen",
  "redeemSessionInvite", "requestSessionAccess", "setMySessionPosition",
].map((name) => [name, vi.fn()])));
vi.mock("@/lib/session-reviews.functions", () => ({ getSessionReviewState: vi.fn(), submitSessionReview: vi.fn() }));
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
vi.mock("@/lib/sessions/join-refusal", () => ({ isJoinRefusalCode: () => false, JOIN_REFUSAL_I18N_KEY: "" }));
vi.mock("@/lib/squad-composition", () => ({ sportUsesPositions: () => false }));
vi.mock("@/lib/routes", () => ({ APP_ORIGIN: "https://ilwirsports.app" }));
vi.mock("@/lib/format-datetime", () => ({ formatSessionRangeLong: () => "Sunday · 2:30 pm–4:00 pm" }));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/lib/friendly-error", () => ({ friendlyError: () => ({ kind: "unknown", title: "Unavailable", description: "Try again" }) }));
vi.mock("@/lib/session-query-actor", () => ({
  actorChangedQueryResult: (value: unknown) => value ?? null,
  isActorChangedError: () => false,
  readForSessionActor: (_actor: unknown, read: () => unknown) => read(),
}));

vi.mock("@/components/ReportingErrorBoundary", () => ({ ReportingErrorBoundary: ({ children }: any) => <>{children}</> }));
vi.mock("@/components/sessions/WeatherCompanion", () => ({ WeatherCompanion: () => <div>Hour-by-hour &amp; nowcast</div> }));
vi.mock("@/components/sessions/PrayerAwareCallout", () => ({ PrayerAwareCallout: () => <div>Prayer reminders begin closer to kickoff.</div> }));
vi.mock("@/components/sessions/PlayerPrayerCard", () => ({ PlayerPrayerCard: () => <div>Player prayer card</div> }));
vi.mock("@/components/sessions/PrayerContextPanel", () => ({ PrayerContextPanel: () => <div>This session is still a few days away — prayer reminders begin closer to kickoff.</div> }));
vi.mock("@/components/sessions/AiConfirmCallsPanel", () => ({
  AiConfirmCallsPanel: ({ initialEnabled }: any) => <div>{initialEnabled ? "AI Confirm Calls enabled" : "AI Confirm Calls — coming soon"}</div>,
}));
vi.mock("@/components/sessions/PremiumSessionMap", () => ({
  PremiumSessionMap: ({ sessionEnded }: any) => (
    <div data-testid="session-map">
      Venue map
      {!sessionEnded && <><button>Warn players about weather</button><p>No nearby mosque markers found yet.</p></>}
    </div>
  ),
}));
vi.mock("@/components/reviews/SessionReviewSection", () => ({ SessionReviewSection: () => <section data-testid="reviews-recap-block">Reviews / recap</section> }));
vi.mock("@/components/reviews/SessionReviewList", () => ({ SessionReviewList: () => <section aria-label="Session reviews">No public reviews yet.</section> }));
vi.mock("@/components/sessions/SessionDetailParts", () => ({
  SessionDetailRecovery: () => null,
  Row: ({ children }: any) => <div>{children}</div>,
  KickoffHero: () => null,
  ParticipantsSection: () => null,
  AdminManageSessionDebug: () => null,
}));

function nullNamed(name: string) { return { [name]: () => null }; }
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
vi.mock("@/components/identity/AvatarTier", () => ({ AvatarTier: () => null, asDisplayTier: (value: unknown) => value }));
vi.mock("@/components/sessions/SessionDetailActionBar", () => ({
  SessionDetailActionBar: ({ isPastSession }: any) => <div>{isPastSession ? "SESSION ENDED" : "SESSION UPCOMING"}</div>,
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
vi.mock("@/components/sessions/SessionChips", () => ({ SessionChips: () => null, SessionChipsGrouped: () => null, toSessionChipInput: () => ({}) }));
vi.mock("@/components/sessions/PrivacyManagerSheet", () => nullNamed("PrivacyManagerSheet"));
vi.mock("@/components/sessions/ManageSessionSheet", () => nullNamed("ManageSessionSheet"));
vi.mock("@/components/ui/ilwir", () => ({ PremiumButton: ({ children }: any) => <button>{children}</button>, CompletionScene: () => null }));
vi.mock("@/components/sessions/SessionInvitesSection", () => nullNamed("SessionInvitesSection"));
vi.mock("@/components/sessions/SessionAccessRequestsSection", () => nullNamed("SessionAccessRequestsSection"));
vi.mock("@/components/sessions/MySessionAccessRequestsSection", () => nullNamed("MySessionAccessRequestsSection"));
vi.mock("@/components/sessions/QrAttendancePass", () => nullNamed("QrAttendancePass"));
vi.mock("@/components/sessions/SessionMvpBanner", () => nullNamed("SessionMvpBanner"));
vi.mock("@/components/sessions/CinematicPaymentStage", () => nullNamed("CinematicPaymentStage"));
vi.mock("@/components/sessions/AwaitingApprovalCard", () => nullNamed("AwaitingApprovalCard"));
vi.mock("@/components/sessions/ParticipantPaymentThread", () => nullNamed("ParticipantPaymentThread"));
vi.mock("@/components/sessions/ApprovalCelebration", () => nullNamed("ApprovalCelebration"));
vi.mock("@/components/sessions/JoinConfirmationScene", () => nullNamed("JoinConfirmationScene"));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => nullNamed("DiamondIcon"));
vi.mock("@/components/RouteErrorFallback", () => nullNamed("RouteErrorFallback"));
vi.mock("@/components/navigation/BackButton", () => nullNamed("BackButton"));
vi.mock("@/components/sessions/SessionWrapupCard", () => nullNamed("SessionWrapupCard"));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SessionDetailPage } from "@/routes/sessions.$sessionId";

const sessionId = "session-023";

function setSession(overrides: Record<string, unknown> = {}) {
  state.sessionData = {
    session: {
      id: sessionId,
      title: "Sunday Football",
      host_id: "host-023",
      status: "open",
      access: "public",
      capacity: 20,
      joined_count: 2,
      fee_cents: 0,
      currency: "MYR",
      start_at: "2026-10-25T14:30:00.000Z",
      end_at: "2026-10-25T16:00:00.000Z",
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

beforeEach(() => { state.userId = "host-023"; setSession(); });
afterEach(() => cleanup());

describe("Spec 023 ended session content", () => {
  it("hides kickoff-only blocks after end while keeping reviews, and keeps forecast for future sessions", async () => {
    setSession({ end_at: "2020-01-01T00:00:00.000Z" });
    const { rerender } = render(<SessionDetailPage />);

    await waitFor(() => expect(screen.getByText("SESSION ENDED")).toBeInTheDocument());
    expect(screen.queryAllByText(/Prayer reminders begin closer to kickoff/i)).toHaveLength(0);
    expect(screen.queryByText(/Hour-by-hour/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Warn players about weather/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/AI Confirm Calls — coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/No nearby mosque markers found yet/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("reviews-recap-block")).toBeInTheDocument();

    setSession({ start_at: "2027-01-01T14:30:00.000Z", end_at: "2027-01-01T16:00:00.000Z" });
    rerender(<SessionDetailPage />);
    expect(await screen.findByText(/Hour-by-hour/i)).toBeInTheDocument();
  });

  it("keeps the enabled AI controls on an ended session", async () => {
    setSession({ end_at: "2020-01-01T00:00:00.000Z", ai_calls_enabled: true });
    render(<SessionDetailPage />);

    expect(await screen.findByText("SESSION ENDED")).toBeInTheDocument();
    expect(screen.getByText("AI Confirm Calls enabled")).toBeInTheDocument();
    expect(screen.queryByText(/AI Confirm Calls — coming soon/i)).not.toBeInTheDocument();
  });

  it("hides the player prayer card after an ended session", async () => {
    state.userId = "player-023";
    setSession({ end_at: "2020-01-01T00:00:00.000Z" });
    state.sessionData.participants = [{ user_id: "player-023", status: "joined" }];
    render(<SessionDetailPage />);

    expect(await screen.findByText("SESSION ENDED")).toBeInTheDocument();
    expect(screen.queryByText("Player prayer card")).not.toBeInTheDocument();
    expect(screen.queryAllByText(/Prayer reminders begin closer to kickoff/i)).toHaveLength(0);
  });

  it("keeps weather warnings and mosque-empty copy behind the map's ended-state gates", () => {
    const source = readFileSync(resolve(__dirname, "../components/sessions/PremiumSessionMap.tsx"), "utf8");

    expect(source).toContain("!sessionEnded && isHost && (risk.tone === \"moderate\" || risk.tone === \"storm\")");
    expect(source).toContain("!sessionEnded && !mosque");
    expect(source).toContain("hasVenueCoords && !(sessionEnded && mosques.length === 0)");
  });
});
