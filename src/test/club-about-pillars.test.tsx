import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

const { mockGetClubDetail } = vi.hoisted(() => ({
  mockGetClubDetail: vi.fn(),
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
    useNavigate: () => vi.fn(),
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

describe("T006: Club About Tab Identity & Five Pillars (Real DOM Render)", () => {
  const clubWithoutDescription = {
    id: "club-alpha-123",
    name: "Alpha FC",
    slug: "alpha-fc",
    region: "Kuala Lumpur",
    description: null, // Zero description provided by club
    member_count: 12,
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

  it("mounts About tab and asserts the Five Pillars and platform attribution render in the DOM with zero 'No description provided.'", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: clubWithoutDescription,
      meRole: "member",
      tournaments: [],
      leagues: [],
      teams: [],
      sessions: [],
      rankings: [],
      announcements: [],
    });

    renderWithClient(<ClubDetailPage />);

    // Switch to About tab
    const aboutTab = await screen.findByRole("tab", { name: "About" });
    fireEvent.click(aboutTab);

    // NEGATIVE CONTROL: 'No description provided.' must NOT exist in the DOM
    expect(screen.queryByText(/no description provided/i)).not.toBeInTheDocument();

    // Club Identity summary
    expect(screen.getByRole("heading", { level: 3, name: "Alpha FC" })).toBeInTheDocument();
    expect(screen.getByText(/Sports community organized on ILWIR in Kuala Lumpur/i)).toBeInTheDocument();

    // ILWIR Community Standard header
    expect(screen.getByText("ILWIR Community Standard")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The Five Pillars of ILWIR" })).toBeInTheDocument();

    // The Five Pillars rendered in list items
    expect(screen.getByText("1. Iman")).toBeInTheDocument();
    expect(screen.getByText(/Faith & Integrity/i)).toBeInTheDocument();

    expect(screen.getByText("2. Leadership")).toBeInTheDocument();
    expect(screen.getByText(/Exemplary Conduct/i)).toBeInTheDocument();

    expect(screen.getByText("3. Workrate")).toBeInTheDocument();
    expect(screen.getByText(/Relentless Effort/i)).toBeInTheDocument();

    expect(screen.getByText("4. Ikhlas")).toBeInTheDocument();
    expect(screen.getByText(/Sincerity & Humility/i)).toBeInTheDocument();

    expect(screen.getByText("5. Respect")).toBeInTheDocument();
    expect(screen.getByText(/Universal Dignity/i)).toBeInTheDocument();

    // Attribution disclaimer: proves attribution is to platform standard, not club words
    expect(
      screen.getByText("Platform standard published by ILWIR. Custom manifesto pending from club leadership."),
    ).toBeInTheDocument();
  });

  it("secondary layer: proves source file contains the five pillars and excludes the old placeholder", () => {
    const clubMainSrc = readFileSync("src/routes/clubs.$clubId.tsx", "utf8");
    expect(clubMainSrc).not.toContain("No description provided.");
    expect(clubMainSrc).toContain("Iman");
    expect(clubMainSrc).toContain("Leadership");
    expect(clubMainSrc).toContain("Workrate");
    expect(clubMainSrc).toContain("Ikhlas");
    expect(clubMainSrc).toContain("Respect");
  });
});
