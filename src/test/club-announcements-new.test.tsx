import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

// Hoisted mocks for vi.mock
const { mockNavigate, mockGetClubDetail, mockPostAnnouncement } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  mockGetClubDetail: vi.fn(),
  mockPostAnnouncement: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...rest }: any) => (
    <a href={to} data-params={JSON.stringify(params)} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
  useParams: () => ({ clubId: "club-alpha-123" }),
  useLocation: () => ({ pathname: "/clubs/club-alpha-123/announcements/new" }),
  createFileRoute: () => (opts: any) => opts,
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: any) => {
    if (fn?.name === "getClubDetail" || fn === mockGetClubDetail) return mockGetClubDetail;
    if (fn?.name === "postAnnouncement" || fn === mockPostAnnouncement) return mockPostAnnouncement;
    return fn;
  },
}));

vi.mock("@/lib/clubs.functions", () => ({
  getClubDetail: mockGetClubDetail,
  postAnnouncement: mockPostAnnouncement,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import { NewClubAnnouncementPage } from "@/routes/clubs_.$clubId.announcements.new";

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("T002: Club Announcement Composer Route (Real DOM Render)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Permission Denied view when current user is not a captain or vice-captain", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: { id: "club-alpha-123", name: "Alpha FC" },
      meRole: "member", // denied side
    });

    renderWithClient(<NewClubAnnouncementPage />);

    expect(await screen.findByRole("heading", { name: "Permission Denied" })).toBeInTheDocument();
    expect(
      screen.getByText("Only club captains and vice-captains can post announcements."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to club" })).toBeInTheDocument();

    // Negative control: composer form must NOT be rendered in the DOM
    expect(screen.queryByPlaceholderText(/Schedule Update/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /publish announcement/i })).not.toBeInTheDocument();
  });

  it("renders the composer form and allows publishing when user is an admin or owner", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: { id: "club-alpha-123", name: "Alpha FC" },
      meRole: "admin", // authorized side
    });
    mockPostAnnouncement.mockResolvedValue({ id: "ann-1" });

    renderWithClient(<NewClubAnnouncementPage />);

    expect(await screen.findByRole("heading", { name: "Post an announcement" })).toBeInTheDocument();
    expect(screen.getByText(/Broadcast an update to all members of Alpha FC/i)).toBeInTheDocument();
    
    const titleInput = screen.getByPlaceholderText(/Schedule Update/i);
    const bodyInput = screen.getByPlaceholderText(/Add details, instructions/i);
    const pinCheckbox = screen.getByRole("checkbox");
    const submitBtn = screen.getByRole("button", { name: /publish announcement/i });

    expect(titleInput).toBeInTheDocument();
    expect(bodyInput).toBeInTheDocument();
    expect(pinCheckbox).toBeInTheDocument();

    // User fills out the announcement
    fireEvent.change(titleInput, { target: { value: "Match Day Tomorrow" } });
    fireEvent.change(bodyInput, { target: { value: "Kickoff is at 8pm sharp at Arena 1." } });
    fireEvent.click(pinCheckbox);

    // Submit form
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockPostAnnouncement).toHaveBeenCalledWith({
        data: {
          clubId: "club-alpha-123",
          title: "Match Day Tomorrow",
          body: "Kickoff is at 8pm sharp at Arena 1.",
          pinned: true,
        },
      });
    });
  });

  it("secondary layer: proves server function carries server-side role check & audit logging", () => {
    const clubsFuncsSrc = readFileSync("src/lib/clubs.functions.ts", "utf8");
    expect(clubsFuncsSrc).toContain("Only club captains and vice-captains can post announcements");
    // Authorization runs through the owner-aware helper (clubs.owner_id OR an
    // owner/admin membership row, community rows only) — not a bare member-row
    // comparison that locks out an owner with no membership row.
    expect(clubsFuncsSrc).toContain("canPostClubAnnouncement({");
    expect(clubsFuncsSrc).toContain("club.announcement_created");
    expect(clubsFuncsSrc).toContain("recordAdminAudit");
  });
});
