import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

const { mockGetClubDetail, mockListClubPlans, mockListClubMemberships } = vi.hoisted(() => ({
  mockGetClubDetail: vi.fn(),
  mockListClubPlans: vi.fn(),
  mockListClubMemberships: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => {
  const Route = {
    useParams: () => ({ clubId: "club-alpha-123" }),
  };
  return {
    Route,
    createFileRoute: () => () => ({ useParams: Route.useParams }),
    Link: ({ children, to, ...rest }: any) => <a href={to} {...rest}>{children}</a>,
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

import { ManageClubPage, EMPTY } from "@/routes/clubs_.$clubId.manage";

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("T003: Club Fee Plan Default Currency (Real DOM Render)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the fee plan creator modal with MYR currency defaulted in the DOM, never SGD", async () => {
    mockGetClubDetail.mockResolvedValue({
      club: { id: "club-alpha-123", name: "Alpha FC", join_policy: "open" },
      meRole: "owner",
    });
    mockListClubPlans.mockResolvedValue({ plans: [] });
    mockListClubMemberships.mockResolvedValue({ memberships: [] });

    renderWithClient(<ManageClubPage />);

    // Wait for page to load and find "New plan" button
    const newPlanBtn = await screen.findByRole("button", { name: /new plan/i });
    expect(newPlanBtn).toBeInTheDocument();

    // Click "New plan" to open the fee plan editor draft modal
    fireEvent.click(newPlanBtn);

    // Modal opens with Plan name placeholder and level 3 heading
    expect(await screen.findByPlaceholderText(/Plan name/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "New plan" })).toBeInTheDocument();

    // The currency badge in the DOM MUST render MYR
    const currencyBadge = screen.getByText("MYR");
    expect(currencyBadge).toBeInTheDocument();

    // NEGATIVE CONTROL: Must NOT render SGD anywhere in the DOM
    expect(screen.queryByText("SGD")).not.toBeInTheDocument();
  });

  it("secondary layer: proves EMPTY draft default object specifies MYR", () => {
    expect(EMPTY.currency).toBe("MYR");
    expect(EMPTY.currency).not.toBe("SGD");
  });

  it("secondary layer: verifies zero club pricing surfaces emit a non-MYR default currency in code", () => {
    const feeFiles = [
      "src/routes/clubs_.$clubId.manage.tsx",
      "src/components/clubs/ClubFeeJoinSheet.tsx",
      // Spec 008 SC-006: the server-side zod default is the backstop for any
      // caller that omits currency — it must be MYR too.
      "src/lib/club-fees.functions.ts",
    ];

    for (const file of feeFiles) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toContain('currency: "SGD"');
      expect(src).not.toContain("currency = 'SGD'");
    }
  });
});
