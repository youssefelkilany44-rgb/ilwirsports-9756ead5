/* eslint-disable @typescript-eslint/no-explicit-any -- vi.mock harness mirrors the loose supabase client shape */
/**
 * Spec 024 T015 + T017 (FR-004, FR-006, FR-007, FR-008, SC-009).
 * Table tab: columns, ordering, form chips, tie-break note, team links, the "Table" label.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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
import { listPublicLeagueTeams } from "@/lib/public-league-teams";
import { StandingsTab } from "@/routes/leagues.$leagueId";

const ROUTE_SRC = readFileSync(resolve(process.cwd(), "src/routes/leagues.$leagueId.tsx"), "utf8");

afterEach(() => {
  cleanup();
  hoisted.tables = {};
});

const TEAMS = [
  {
    id: "t-home",
    season_id: "s1",
    name: "Lions",
    club_id: null,
    captain_user_id: "c1",
    status: "confirmed",
    featured: false,
    created_at: "",
    captain_display_name: null,
    captain_avatar_url: null,
    captain_display_tier: "free",
  },
  {
    id: "t-away",
    season_id: "s1",
    name: "Tigers",
    club_id: null,
    captain_user_id: "c2",
    status: "confirmed",
    featured: false,
    created_at: "",
    captain_display_name: null,
    captain_avatar_url: null,
    captain_display_tier: "free",
  },
  {
    id: "t-bears",
    season_id: "s1",
    name: "Bears",
    club_id: null,
    captain_user_id: "c3",
    status: "confirmed",
    featured: false,
    created_at: "",
    captain_display_name: null,
    captain_avatar_url: null,
    captain_display_tier: "free",
  },
];

// Lions and Tigers both have 6 points; Lions has the better goal difference.
const STANDINGS = [
  {
    team_id: "t-away",
    played: 2,
    won: 2,
    drawn: 0,
    lost: 0,
    goals_for: 4,
    goals_against: 3,
    points: 6,
  },
  {
    team_id: "t-bears",
    played: 2,
    won: 0,
    drawn: 0,
    lost: 2,
    goals_for: 1,
    goals_against: 5,
    points: 0,
  },
  {
    team_id: "t-home",
    played: 2,
    won: 2,
    drawn: 0,
    lost: 0,
    goals_for: 5,
    goals_against: 2,
    points: 6,
  },
];

const FIXTURES = [
  {
    round: 1,
    status: "played",
    sheet_status: "confirmed",
    home_score: 2,
    away_score: 1,
    scheduled_at: "2027-03-01T12:00:00Z",
    home_team_id: "t-home",
    away_team_id: "t-away",
  },
  // Pending result: must not count towards form or tie-breaks.
  {
    round: 2,
    status: "played",
    sheet_status: "pending_confirm",
    home_score: 41,
    away_score: 37,
    scheduled_at: "2027-03-06T12:00:00Z",
    home_team_id: "t-away",
    away_team_id: "t-bears",
  },
];

function renderTable(
  opts: { standings?: unknown[]; tiebreak?: string | null; fixtures?: unknown[] } = {},
) {
  hoisted.tables.league_standings = { data: opts.standings ?? STANDINGS };
  hoisted.tables.league_fixtures = { data: opts.fixtures ?? FIXTURES };
  hoisted.tables.league_seasons = {
    data: opts.tiebreak ? { tiebreak_version: opts.tiebreak } : [],
  };
  hoisted.tables.clubs = { data: [] };
  vi.mocked(listPublicLeagueTeams).mockResolvedValue(TEAMS as any);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StandingsTab seasonId="s1" leagueId="L1" uid={null} myTier={null} onScoring={() => {}} />
    </QueryClientProvider>,
  );
}

const bodyRows = () =>
  screen.getAllByRole("row").filter((r) => /Lions|Tigers|Bears/.test(r.textContent ?? ""));

describe("Table tab (T015)", () => {
  it("shows Pos, Team, P, W, D, L, GF, GA, GD, Pts and Form columns", async () => {
    renderTable();
    await screen.findByRole("table");
    for (const name of ["Pos", "Team", "P", "W", "D", "L", "GF", "GA", "GD", "Pts", "Form"]) {
      expect(screen.getByRole("columnheader", { name })).toBeTruthy();
    }
  });

  it("ranks equal points by goal difference: Lions above Tigers", async () => {
    renderTable();
    await screen.findByRole("table");
    const order = bodyRows().map((r) =>
      /Lions/.test(r.textContent ?? "")
        ? "Lions"
        : /Tigers/.test(r.textContent ?? "")
          ? "Tigers"
          : "Bears",
    );
    expect(order).toEqual(["Lions", "Tigers", "Bears"]);
  });

  it("form chips use confirmed results only", async () => {
    renderTable();
    await screen.findByRole("table");
    const tigers = bodyRows().find((r) => /Tigers/.test(r.textContent ?? ""))!;
    expect(within(tigers).getByRole("group", { name: /last five/i }).textContent).toBe("L");
    const lions = bodyRows().find((r) => /Lions/.test(r.textContent ?? ""))!;
    expect(within(lions).getByRole("group", { name: /last five/i }).textContent).toBe("W");
  });

  it("states the v1 tie-break order with no provisional wording", async () => {
    renderTable();
    const note = await screen.findByText(/^Ties: /);
    expect(note.textContent).toBe(
      "Ties: points, goal difference, goals scored, head-to-head, then name.",
    );
    expect(document.body.textContent).not.toMatch(/provisional|placeholder/i);
  });

  it("states the v2 tie-break when the season uses it", async () => {
    renderTable({ tiebreak: "v2-pts-gd-gs-h2h-fairplay" });
    const note = await screen.findByText(/^Ties: /);
    expect(note.textContent).toMatch(/fair play/);
  });

  it("says the table opens after the first result when there are no rows", async () => {
    renderTable({ standings: [] });
    expect(await screen.findByText("Table opens after the first result")).toBeTruthy();
  });

  it("head-to-head uses confirmed results only: a pending result never reorders teams", async () => {
    // Lions and Tigers are level on points, GD and GS. The only confirmed meeting
    // is Tigers 1-0 Lions. A pending Lions 9-0 Tigers must not count, so Tigers
    // rank above Lions. If it counted, the head-to-head would be level and the
    // name tie-break would put Lions first.
    const level = [
      {
        team_id: "t-home",
        played: 2,
        won: 1,
        drawn: 0,
        lost: 1,
        goals_for: 5,
        goals_against: 2,
        points: 3,
      },
      {
        team_id: "t-away",
        played: 2,
        won: 1,
        drawn: 0,
        lost: 1,
        goals_for: 5,
        goals_against: 2,
        points: 3,
      },
    ];
    const meetings = [
      {
        round: 1,
        status: "played",
        sheet_status: "confirmed",
        home_score: 0,
        away_score: 1,
        scheduled_at: "2027-03-01T12:00:00Z",
        home_team_id: "t-home",
        away_team_id: "t-away",
      },
      {
        round: 2,
        status: "played",
        sheet_status: "pending_confirm",
        home_score: 9,
        away_score: 0,
        scheduled_at: "2027-03-06T12:00:00Z",
        home_team_id: "t-home",
        away_team_id: "t-away",
      },
    ];
    renderTable({ standings: level, fixtures: meetings });
    await screen.findByRole("table");
    const order = bodyRows().map((r) => (/Lions/.test(r.textContent ?? "") ? "Lions" : "Tigers"));
    expect(order).toEqual(["Tigers", "Lions"]);
  });

  it("the tab is labelled Table, never Honours", () => {
    expect(ROUTE_SRC).toMatch(/\["standings",\s*"Table"\]/);
    expect(ROUTE_SRC).not.toMatch(/\["standings",\s*"Honours"\]/);
  });
});

describe("Table tab team links (T017)", () => {
  it("links each team name to its public team page", async () => {
    renderTable();
    await screen.findByRole("table");
    const link = screen.getByRole("link", { name: "Lions" });
    expect(link.getAttribute("href")).toBe("/leagues/L1/team/t-home");
  });
});
