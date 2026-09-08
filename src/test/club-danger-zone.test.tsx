import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockGetClubDetail, mockDeleteClub } = vi.hoisted(() => ({
  mockGetClubDetail: vi.fn(),
  mockDeleteClub: vi.fn(),
}));
const mockNavigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => {
  const Route = {
    useParams: () => ({ clubId: "club-alpha-123" }),
  };
  return {
    Route,
    createFileRoute: () => () => ({ useParams: Route.useParams }),
    Link: ({ children, to, ...rest }: any) => <a href={to} {...rest}>{children}</a>,
    useNavigate: () => mockNavigate,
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
  deleteClub: (...args: any[]) => mockDeleteClub(...args),
  getClubEarnings: vi.fn().mockResolvedValue({ totalRevenueCents: 0 }),
}));

vi.mock("@/lib/club-fees.functions", () => ({
  listClubPlans: vi.fn().mockResolvedValue({ plans: [] }),
  listClubMemberships: vi.fn().mockResolvedValue({ memberships: [] }),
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

vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ tier: "pro", isResolved: true }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { ManageClubPage } from "@/routes/clubs_.$clubId.manage";

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("Danger zone — owner-only club delete with typed confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClubDetail.mockResolvedValue({
      club: { id: "club-alpha-123", name: "Alpha FC", join_policy: "open" },
      members: [],
      meRole: "owner",
      authority: "owner",
    });
  });

  afterEach(() => {
    cleanup();
  });

  async function openDangerZone() {
    renderWithClient(<ManageClubPage />);
    // Radix tab triggers activate on pointer-down in this harness.
    fireEvent.mouseDown(await screen.findByRole("tab", { name: /settings/i }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("button", { name: /delete this club/i }));
  }

  it("arms a typed confirmation and deletes only on an exact name match", async () => {
    mockDeleteClub.mockResolvedValue({ ok: true, deletedClubId: "club-alpha-123" });
    await openDangerZone();

    const input = await screen.findByLabelText(/club name/i);
    const confirm = screen.getByRole("button", { name: /delete permanently/i });
    // A wrong name keeps the destructive action disarmed.
    fireEvent.change(input, { target: { value: "Alpha" } });
    expect(confirm).toBeDisabled();

    fireEvent.change(input, { target: { value: "Alpha FC" } });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);

    await waitFor(() => {
      expect(mockDeleteClub).toHaveBeenCalledWith({
        data: { clubId: "club-alpha-123" },
      });
    });
    expect(mockNavigate).toHaveBeenCalledWith({ to: "/clubs" });
  });

  it("stays hidden for vice-captains (admin but not owner)", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: { id: "club-alpha-123", name: "Alpha FC", join_policy: "open" },
      members: [],
      meRole: "admin",
      authority: "admin",
    });
    renderWithClient(<ManageClubPage />);
    fireEvent.mouseDown(await screen.findByRole("tab", { name: /settings/i }), {
      button: 0,
      ctrlKey: false,
    });
    await screen.findByText(/who can join/i);
    expect(screen.queryByRole("button", { name: /delete this club/i })).not.toBeInTheDocument();
  });
});
