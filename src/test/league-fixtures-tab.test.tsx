/* eslint-disable @typescript-eslint/no-explicit-any -- vi.mock harness mirrors the loose supabase client shape */
/**
 * Spec 024 T016 + T017 (FR-003, FR-005, FR-008, SC-002).
 * Fixtures tab: matchweek picker, match list, pending score replaced, team links, empty state.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const hoisted = vi.hoisted(() => ({
  tables: {} as Record<
    string,
    { data?: unknown; error?: { message: string } | null; pending?: boolean }
  >,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, ...rest }: any) => (
    <a
      href={String(to)
        .replace("$leagueId", params?.leagueId ?? "")
        .replace("$seasonId", params?.seasonId ?? "")
        .replace("$teamId", params?.teamId ?? "")}
      {...rest}
    >
      {children}
    </a>
  ),
  Outlet: () => null,
  notFound: () => new Error("not found"),
  useChildMatches: () => [],
  createFileRoute: () => () => ({}),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/client", () => {
  const builder = (table: string) => {
    const cfg = hoisted.tables[table] ?? {};
    const res = () => ({ data: cfg.data ?? [], error: cfg.error ?? null });
    const never = new Promise(() => {});
    const b: any = {
      select: () => b,
      eq: () => b,
      in: () => b,
      order: () => b,
      maybeSingle: () => (cfg.pending ? never : Promise.resolve(res())),
      single: () => (cfg.pending ? never : Promise.resolve(res())),
      then: (ok: any, bad: any) => (cfg.pending ? never : Promise.resolve(res())).then(ok, bad),
    };
    return b;
  };
  return { supabase: { from: (t: string) => builder(t) } };
});
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: () => () => undefined,
}));
vi.mock("@/lib/public-league-teams", () => ({
  listPublicLeagueTeams: vi.fn(async () => []),
  withCaptain: (t: any) => ({
    ...t,
    captain: { display_name: null, avatar_url: null, display_tier: "free" },
  }),
}));
vi.mock("@/components/clubs/ClubAffiliationBadge", () => ({ ClubAffiliationBadge: () => null }));
vi.mock("@/components/clubs/ClubCrest", () => ({ ClubCrest: () => null }));
vi.mock("@/components/identity/AvatarTier", () => ({
  AvatarTier: () => null,
  asDisplayTier: (t: string) => t,
}));
vi.mock("@/components/feature/PerkGate", () => ({ PerkGate: () => null }));
vi.mock("@/components/leagues/StandingsRankUp", () => ({ StandingsRankUp: () => null }));
vi.mock("@/components/leagues/HonoursPodium", () => ({ HonoursPodium: () => null }));
vi.mock("@/components/membership/MemberFeeDiscount", () => ({ MemberFeeDiscount: () => null }));
vi.mock("@/components/staff/StaffLeagueChip", () => ({ StaffLeagueChip: () => null }));
vi.mock("@/components/leagues/flex/FlexLeagueShell", () => ({ FlexLeagueShell: () => null }));
vi.mock("@/components/leagues/FlexHowItWorks", () => ({ FlexHowItWorks: () => null }));
vi.mock("@/components/leagues/LeagueQuickGuide", () => ({ QuickGuideButton: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/ui/Shimmer", () => ({ Shimmer: () => null }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: "free" }) }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => null }));
vi.mock("@/lib/league-analytics.functions", () => ({ getAdvancedStandings: {} }));
vi.mock("@/lib/league-match-events.functions", () => ({ getSeasonScorers: vi.fn() }));
vi.mock("@/lib/league-sheet-confirm.functions", () => ({
  getSeasonMvps: vi.fn(),
  getFixtureMvp: vi.fn(),
}));
import { FixturesTab } from "@/routes/leagues.$leagueId";

afterEach(() => {
  cleanup();
  hoisted.tables = {};
});

const FIXTURES = [
  {
    id: "f1",
    round: 1,
    status: "played",
    sheet_status: "confirmed",
    home_score: 2,
    away_score: 1,
    scheduled_at: "2027-03-01T12:00:00Z",
    session_id: null,
    home_team_id: "t-home",
    away_team_id: "t-away",
    home: { name: "Lions" },
    away: { name: "Tigers" },
  },
  {
    id: "f2",
    round: 2,
    status: "played",
    sheet_status: "pending_confirm",
    home_score: 41,
    away_score: 37,
    scheduled_at: "2027-03-06T12:00:00Z",
    session_id: null,
    home_team_id: "t-away",
    away_team_id: "t-bears",
    home: { name: "Tigers" },
    away: { name: "Bears" },
  },
  {
    id: "f3",
    round: 2,
    status: "scheduled",
    sheet_status: "draft",
    home_score: null,
    away_score: null,
    scheduled_at: "2027-03-10T18:30:00Z",
    session_id: null,
    home_team_id: "t-home",
    away_team_id: "t-bears",
    home: { name: "Lions" },
    away: { name: "Bears" },
  },
];

function renderFixtures() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FixturesTab seasonId="s1" leagueId="L1" />
    </QueryClientProvider>,
  );
}

describe("Fixtures tab (T016)", () => {
  it("builds the matchweek picker from the distinct rounds and opens the first unfinished one", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderFixtures();
    const one = await screen.findByRole("button", { name: "Matchweek 1" });
    const two = screen.getByRole("button", { name: "Matchweek 2" });
    expect(one.getAttribute("aria-pressed")).toBe("false");
    expect(two.getAttribute("aria-pressed")).toBe("true");
  });

  it("replaces a pending score with the awaiting message and never prints it", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderFixtures();
    await screen.findByRole("button", { name: "Matchweek 2" });
    expect(screen.getByText("Result awaiting confirmation")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/41|37/);
  });

  it("shows a confirmed score when the picker moves to that matchweek", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderFixtures();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Matchweek 1" }));
    expect(screen.getByText("2 — 1")).toBeTruthy();
  });

  it("says fixtures are not published yet when there are none", async () => {
    hoisted.tables.league_fixtures = { data: [] };
    renderFixtures();
    expect(await screen.findByText("Fixtures are not published yet")).toBeTruthy();
  });

  it("opens the match detail, which asks a guest to sign in", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderFixtures();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Matchweek 1" }));
    await user.click(screen.getByRole("button", { name: /match details: lions vs tigers/i }));
    expect(screen.getByText("Sign in to see goals, cards and lineups.")).toBeTruthy();
  });
});

describe("Fixtures tab team links (T017)", () => {
  it("links every team name in the list to its team page", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderFixtures();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Matchweek 2" }));
    const bears = screen.getAllByRole("link", { name: "Bears" });
    expect(bears.length).toBeGreaterThanOrEqual(2);
    for (const link of bears) expect(link.getAttribute("href")).toBe("/leagues/L1/team/t-bears");
  });
});
