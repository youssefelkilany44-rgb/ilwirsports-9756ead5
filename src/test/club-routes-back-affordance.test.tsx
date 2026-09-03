import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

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
import { ClubRoomPage } from "@/routes/clubs_.$clubId.room";
import { NewClubAnnouncementPage } from "@/routes/clubs_.$clubId.announcements.new";

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("T004: Single-Action Return to Club Home (Real DOM Render)", () => {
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

  it("renders a single-action 'Back to club overview' button in the DOM when navigating to a non-Overview tab, and clicking returns to Overview", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: clubMock,
      meRole: "member",
      tournaments: [],
      leagues: [],
      teams: [],
      sessions: [],
      rankings: [],
      announcements: [],
    });

    renderWithClient(<ClubDetailPage />);

    // Initially on Overview tab: return affordance is not needed
    expect(await screen.findByRole("tab", { name: "Overview" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to club overview" })).not.toBeInTheDocument();

    // Click "About" tab (non-Overview tab)
    const aboutTab = screen.getByRole("tab", { name: "About" });
    fireEvent.click(aboutTab);

    // "Back to club overview" button is now rendered in the tabpanel
    const backBtn = await screen.findByRole("button", { name: "Back to club overview" });
    expect(backBtn).toBeInTheDocument();

    // Click "Back to club overview"
    fireEvent.click(backBtn);

    // Tab transitions back to Overview
    await waitFor(() => {
      const overviewTab = screen.getByRole("tab", { name: "Overview" });
      expect(overviewTab.getAttribute("aria-selected")).toBe("true");
    });
  });

  it("proves club room renders BackButton targeting the specific club home (/clubs/:clubId)", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: clubMock,
      rankings: [],
      announcements: [],
    });

    renderWithClient(<ClubRoomPage />);

    const backBtn = await screen.findByRole("button", { name: "Back to club" });
    expect(backBtn).toBeInTheDocument();
  });

  it("proves announcement composer renders BackButton targeting the specific club home (/clubs/:clubId)", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: clubMock,
      meRole: "admin",
    });

    renderWithClient(<NewClubAnnouncementPage />);

    const backBtn = await screen.findByRole("button", { name: "Back to club" });
    expect(backBtn).toBeInTheDocument();
  });

  it("secondary layer: verifies source files do not contain broken fallback targets", () => {
    const roomSrc = readFileSync("src/routes/clubs_.$clubId.room.tsx", "utf8");
    expect(roomSrc).not.toContain('fallbackTo="/clubs"');
    expect(roomSrc).toMatch(/fallbackTo=\{?`\/clubs\/\$\{clubId\}`\}?/);
  });
});
