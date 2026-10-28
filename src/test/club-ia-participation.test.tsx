import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

const { mockGetClubDetail, mockListClubPlans, mockListClubMemberships } = vi.hoisted(() => ({
  mockGetClubDetail: vi.fn(),
  mockListClubPlans: vi.fn(),
  mockListClubMemberships: vi.fn(),
}));

// T010: a club owner sees "Launch a league" / "Run a tournament" only while
// the owner's switch `clubs_may_create_leagues` is ON. These suites exercise
// that experience, so the switch is ON here. The OFF case is pinned in
// src/test/026-club-cta-policy.test.tsx.
vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlag: () => ({ key: "clubs_may_create_leagues", enabled: true, source: "test" }),
}));

vi.mock("@tanstack/react-router", () => {
  const Route = {
    useParams: () => ({ clubId: "club-alpha-123" }),
  };
  return {
    Route,
    createFileRoute: () => () => ({ useParams: Route.useParams }),
    Link: ({ children, to, search, ...rest }: any) => (
      <a href={to} data-search={JSON.stringify(search)} {...rest}>
        {children}
      </a>
    ),
    useNavigate: () => vi.fn(),
    useLocation: () => ({ pathname: "/clubs/club-alpha-123/manage", search: {}, hash: "", state: {} }),
    useRouterState: () => ({}),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: any) => fn,
  };
});

vi.mock("@/lib/clubs.functions", () => ({
  getClubDetail: (...args: any[]) => mockGetClubDetail(...args),
  updateMemberRole: vi.fn(),
  transferClubOwnership: vi.fn(),
  removeClubMember: vi.fn(),
  deleteClub: vi.fn(),
  getClubEarnings: vi.fn().mockResolvedValue({ totalRevenueCents: 0 }),
}));

vi.mock("@/lib/payouts.functions", () => ({
  getOrganizerEarnings: vi.fn().mockResolvedValue({
    totalNet: 0,
    monthly: [],
  }),
}));

vi.mock("@/lib/club-fees.functions", () => ({
  listClubPlans: (...args: any[]) => mockListClubPlans(...args),
  listClubMemberships: (...args: any[]) => mockListClubMemberships(...args),
  upsertClubPlan: vi.fn(),
  deleteClubPlan: vi.fn(),
  approveClubMembership: vi.fn(),
  rejectClubMembership: vi.fn(),
}));

vi.mock("@/lib/club-join-requests.functions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/club-join-requests.functions")>();
  return {
    ...actual,
    setClubJoinPolicy: vi.fn(),
  };
});

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "u-owner-1", email: "owner@ilwir.test" },
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { Competitions } from "@/components/clubs/detail/Competitions";
import { ManageClubPage } from "@/routes/clubs_.$clubId.manage";

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function selectRadixTab(trigger: HTMLElement) {
  fireEvent.mouseDown(trigger, { button: 0, ctrlKey: false });
}

describe("T013 & T014: Information Architecture — Participation Before Administration (Real DOM Render)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("T013: renders Competitions and proves via DOM document position that participation elements precede organiser administration controls", () => {
    renderWithClient(
      <Competitions
        clubId="club-alpha-123"
        tournaments={[
          { id: "t-1", name: "Summer Champions Cup", status: "registration_open" },
        ]}
        leagues={[
          { id: "l-1", name: "Klang Valley Super League", status: "in_progress" },
        ]}
        teams={[
          { id: "tm-1", name: "Alpha Squad A", status: "active", league_name: "Klang Valley Super League" },
        ]}
        tournamentsState="ready"
        leaguesState="ready"
        teamsState="ready"
        authority="owner"
      />,
    );

    // Participation elements in the DOM
    const leaguesHeading = screen.getByText("Leagues organized by club");
    const leagueItem = screen.getByText("Klang Valley Super League");
    const tournamentsHeading = screen.getByText(/Tournaments & Playoffs/i);
    const tournamentItem = screen.getByText("Summer Champions Cup");
    const teamsHeading = screen.getByText("Teams representing club");
    const teamItem = screen.getByText("Alpha Squad A");

    // Organiser controls container & buttons in the DOM
    const organiserControlsHeading = screen.getByText("Organiser controls");
    const runTournamentBtn = screen.getByRole("link", { name: /run tournament/i });
    const launchLeagueBtn = screen.getByRole("link", { name: /launch league/i });

    // Assert that participation sections precede organiser controls in document order
    expect(leaguesHeading.compareDocumentPosition(organiserControlsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(leagueItem.compareDocumentPosition(organiserControlsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tournamentsHeading.compareDocumentPosition(organiserControlsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tournamentItem.compareDocumentPosition(organiserControlsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teamsHeading.compareDocumentPosition(organiserControlsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teamItem.compareDocumentPosition(organiserControlsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Assert that tournament & league items precede the specific action buttons
    expect(tournamentItem.compareDocumentPosition(runTournamentBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(leagueItem.compareDocumentPosition(launchLeagueBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("T014: renders ManageClubPage and proves all four tabs display a one-line purpose statement in the DOM", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: { id: "club-alpha-123", name: "Alpha FC", join_policy: "open" },
      meRole: "owner",
      members: [],
    });
    mockListClubPlans.mockResolvedValue({ plans: [] });
    mockListClubMemberships.mockResolvedValue({ memberships: [] });

    renderWithClient(<ManageClubPage />);

    // 1. Members Tab (default active)
    expect(
      await screen.findByText("Manage your club roster, assign leadership roles, and configure membership fee tiers."),
    ).toBeInTheDocument();

    // 2. Earnings Tab
    const earningsTab = screen.getByRole("tab", { name: /earnings/i });
    selectRadixTab(earningsTab);
    expect(
      await screen.findByText("Track membership revenue, active subscriptions, and platform payout distributions."),
    ).toBeInTheDocument();

    // 3. Compete Tab
    const competeTab = screen.getByRole("tab", { name: /create/i });
    selectRadixTab(competeTab);
    expect(
      await screen.findByText("Spin up tournaments, launch ongoing league seasons, and organize club competition."),
    ).toBeInTheDocument();

    // 4. Settings Tab
    const settingsTab = screen.getByRole("tab", { name: /settings/i });
    selectRadixTab(settingsTab);
    expect(
      await screen.findByText("Configure club admission rules, view profile identifiers, and manage ownership settings."),
    ).toBeInTheDocument();
  });

  it("secondary layer: verifies source files contain the IA controls and purpose statements", () => {
    const competitionsSrc = readFileSync("src/components/clubs/detail/Competitions.tsx", "utf8");
    const manageSrc = readFileSync("src/routes/clubs_.$clubId.manage.tsx", "utf8");

    expect(competitionsSrc).toContain("Organiser controls");
    expect(manageSrc).toContain("Manage your club roster");
    expect(manageSrc).toContain("Track membership revenue");
    expect(manageSrc).toContain("Spin up tournaments");
    expect(manageSrc).toContain("Configure club admission rules");
  });
});
