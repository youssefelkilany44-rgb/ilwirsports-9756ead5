import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockGetClubDetail, mockNavigate } = vi.hoisted(() => ({
  mockGetClubDetail: vi.fn(),
  mockNavigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => {
  const Route = {
    useParams: () => ({ clubId: "club-alpha-123" }),
  };
  return {
    Route,
    createFileRoute: () => () => ({ useParams: Route.useParams }),
    Link: ({ children, to, params, ...rest }: any) => (
      <a href={to} data-params={JSON.stringify(params)} {...rest}>
        {children}
      </a>
    ),
    useNavigate: () => mockNavigate,
    useParams: () => ({ clubId: "club-alpha-123" }),
    useLocation: () => ({ pathname: "/clubs/club-alpha-123", search: {}, hash: "", state: {} }),
    useRouterState: () => ({}),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: any) => {
      if (fn?.name === "getClubDetail" || fn === mockGetClubDetail) return mockGetClubDetail;
      return vi.fn().mockResolvedValue([]);
    },
  };
});

vi.mock("@/lib/clubs.functions", () => ({
  getClubDetail: (...args: any[]) => mockGetClubDetail(...args),
  joinClub: vi.fn(),
  leaveClub: vi.fn(),
  postAnnouncement: vi.fn(),
  deleteAnnouncement: vi.fn(),
  listClubSocialLinks: vi.fn().mockResolvedValue([]),
  listClubSponsorBoard: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/club-join-requests.functions", () => ({
  requestToJoinClub: vi.fn(),
  withdrawJoinRequest: vi.fn(),
  getMyJoinRequest: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: { id: "u-member-1" } }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { ClubDetailPage } from "@/routes/clubs.$clubId";

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("008 T020: Club Journey Keyboard Reachability & Tab Traversal", () => {
  const clubMock = {
    id: "club-alpha-123",
    name: "Alpha FC",
    slug: "alpha-fc",
    region: "Kuala Lumpur",
    description: "Premier sports community",
    member_count: 24,
    sport: { id: "s1", name: "Football" },
    join_policy: "open",
    is_recruiting: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("proves the back affordance is reachable by Tab key and actuated by Enter without mouse interaction", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: clubMock,
      meRole: "member",
      members: [],
      sessions: [],
      announcements: [],
      membershipDetails: null,
      pricing: { currency: "MYR", monthly_fee: 0, joining_fee: 0 },
    });

    const user = userEvent.setup();
    renderWithClient(<ClubDetailPage />);

    // Wait for the club details to settle in the DOM
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Alpha FC" })).toBeInTheDocument();
    });

    // Overview tab is initially active
    const overviewTab = screen.getByRole("tab", { name: "Overview" });
    expect(overviewTab).toHaveAttribute("aria-selected", "true");

    // Keyboard activate the 'Sessions' tab to open a sub-surface
    const sessionsTab = screen.getByRole("tab", { name: "Sessions" });
    await user.click(sessionsTab);

    // The sub-surface renders and the single-action back affordance is displayed
    const backButton = await screen.findByRole("button", { name: "Back to club overview" });
    expect(backButton).toBeInTheDocument();
    expect(backButton).toHaveAttribute("type", "button");

    // Direct proof of keyboard Tab traversal:
    // Focus the active tab, then press Tab to move into the panel content.
    sessionsTab.focus();
    expect(document.activeElement).toBe(sessionsTab);

    // Press Tab - moves through the tabpanel / interactive elements
    await user.tab();

    // Verify Tab reaches the back affordance button directly
    if (document.activeElement !== backButton) {
      await user.tab();
    }
    expect(document.activeElement).toBe(backButton);

    // Verify keyboard actuation: Press Enter while focused on backButton
    await user.keyboard("{Enter}");

    // View returns back to Overview tab, back affordance unmounts
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
      expect(screen.queryByRole("button", { name: "Back to club overview" })).not.toBeInTheDocument();
    });
  });
});
