import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClubHeader } from "@/components/clubs/detail/ClubHeader";
import { NextSession } from "@/components/clubs/detail/NextSession";
import { Competitions } from "@/components/clubs/detail/Competitions";
import { Announcements } from "@/components/clubs/detail/Announcements";
import { SocialLinks } from "@/components/clubs/detail/SocialLinks";
import { Roster } from "@/components/clubs/detail/Roster";
import { Rankings } from "@/components/clubs/detail/Rankings";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/clubs/test", search: {}, hash: "", state: {} }),
  useRouterState: () => ({}),
}));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

function renderWithClient(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("US3 — Club Dashboard First-Screen Components", () => {
  const clubMock = {
    id: "club-abc",
    name: "KL Strikers",
    slug: "kl-strikers",
    member_count: 14,
    region: "Kuala Lumpur",
    description: "Premier futsal club in KL",
    sport: { id: "s1", name: "Futsal", slug: "futsal" },
    is_recruiting: true,
    join_policy: "open",
  };

  it("renders club header with compact form when no banner is provided", () => {
    const { container } = renderWithClient(
      <ClubHeader
        club={clubMock}
        authority="member"
        upcomingCount={2}
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: "KL Strikers" })).toBeInTheDocument();
    expect(screen.getByText("Futsal")).toBeInTheDocument();
    expect(screen.getByText(/14 members/i)).toBeInTheDocument();
    expect(screen.getByText(/2 upcoming/i)).toBeInTheDocument();
    // FR-006: Header collapses when no banner_url is present (no fixed height 44rem banner)
    expect(container.querySelector('[style*="background-image"]')).toBeNull();
  });

  it("renders next session with venue, date, and join affordance", () => {
    render(
      <NextSession
        clubId={clubMock.id}
        authority="member"
        state="ready"
        sessions={[
          {
            id: "sess-1",
            title: "Thursday Night Futsal",
            start_at: "2026-09-05T20:00:00Z",
            venue_name: "Subang Sports Center",
            capacity: 10,
          },
        ]}
      />
    );

    expect(screen.getByText("Thursday Night Futsal")).toBeInTheDocument();
    expect(screen.getByText(/Subang Sports Center/i)).toBeInTheDocument();
    expect(screen.getByText(/10 spots/i)).toBeInTheDocument();
  });

  it("renders competitions with distinct groups", () => {
    render(
      <Competitions
        clubId={clubMock.id}
        authority="member"
        tournaments={[
          {
            id: "trn-1",
            name: "KL Cup 2026",
            status: "open",
            starts_at: "2026-10-01T10:00:00Z",
          },
        ]}
        leagues={[
          {
            id: "lg-1",
            name: "Selangor League Div 1",
            status: "active",
            format: "team_league",
            sport: "futsal",
          },
        ]}
        teams={[]}
        tournamentsState="ready"
        leaguesState="ready"
        teamsState="unavailable"
        teamsReason="unshipped"
      />
    );

    expect(screen.getByText("Selangor League Div 1")).toBeInTheDocument();
    expect(screen.getByText("KL Cup 2026")).toBeInTheDocument();
    expect(screen.getByText(/Not available yet/i)).toBeInTheDocument();
  });

  it("renders announcements with pinned item at the top", () => {
    render(
      <Announcements
        clubId={clubMock.id}
        authority="member"
        state="ready"
        announcements={[
          {
            id: "ann-1",
            title: "Regular Notice",
            body: "Normal update",
            pinned: false,
            created_at: "2026-08-30T10:00:00Z",
          },
          {
            id: "ann-2",
            title: "Pinned Important Rule",
            body: "Wear proper shoes",
            pinned: true,
            created_at: "2026-08-20T10:00:00Z",
          },
        ]}
      />
    );

    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Pinned Important Rule");
    expect(items[1]).toHaveTextContent("Regular Notice");
  });

  it("renders social & WhatsApp links with sport/region label", () => {
    render(
      <SocialLinks
        links={[{ id: "s1", platform: "instagram", url: "https://instagram.com/klstrikers" }]}
        whatsappGroups={[
          { id: "wg1", name: "KL Futsal", invite_url: "https://chat.whatsapp.com/123" },
        ]}
      />
    );

    expect(screen.getByText(/Regional & Sport Community Links/i)).toBeInTheDocument();
    expect(screen.getByTitle(/WhatsApp/i)).toBeInTheDocument();
    expect(screen.getByTitle(/Instagram/i)).toBeInTheDocument();
  });

  it("renders rankings with division and point totals", () => {
    render(
      <Rankings
        currentDivision="Division 1"
        state="ready"
        rankings={[
          {
            user_id: "u1",
            points: 120,
            wins: 10,
            losses: 2,
            mvp_count: 3,
            profiles: { display_name: "Striker 9" },
          },
        ]}
      />
    );

    expect(screen.getByText("Division 1")).toBeInTheDocument();
    expect(screen.getByText("Striker 9")).toBeInTheDocument();
    expect(screen.getByText("120 pts")).toBeInTheDocument();
    expect(screen.getByText(/3 MVP/i)).toBeInTheDocument();
  });
});
