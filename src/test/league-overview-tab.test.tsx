/* eslint-disable @typescript-eslint/no-explicit-any -- vi.mock harness mirrors the loose supabase client shape */
/**
 * Spec 024 T014 (FR-001, FR-002, FR-003, SC-002, SC-009).
 * Overview tab: season header, status card, latest results, next up.
 * Four states: loading, "Season opens soon", "Fixtures are not published yet", error with retry.
 * A pending score must not appear anywhere in the section.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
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
        .replace("$seasonId", params?.seasonId ?? "")}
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

import { OverviewTab } from "@/routes/leagues.$leagueId";

afterEach(() => {
  cleanup();
  hoisted.tables = {};
});

const SEASON = {
  id: "s1",
  name: "Season 1",
  status: "open",
  entry_fee_cents: 0,
  currency: "MYR",
  max_teams: 8,
  starts_at: null,
};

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

function renderOverview(activeSeasonId: string | null = "s1") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OverviewTab
        seasons={activeSeasonId ? [SEASON] : []}
        leagueId="L1"
        activeSeasonId={activeSeasonId}
        formatLabel="Team league"
      />
    </QueryClientProvider>,
  );
}

describe("Overview tab (T014)", () => {
  it("success: season header, status card, latest result and next up", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderOverview();
    const section = await screen.findByRole("region", { name: /season overview/i });
    const view = within(section);
    expect(view.getByRole("heading", { name: "Season 1" })).toBeTruthy();
    expect(view.getByText("Team league")).toBeTruthy();
    expect(view.getByText("Matchweek 1 complete · next matches 11 Mar")).toBeTruthy();
    expect(view.getByText("2 — 1")).toBeTruthy();
    expect(view.getByText(/next up/i)).toBeTruthy();
  });

  it("hides a pending score everywhere in the section", async () => {
    hoisted.tables.league_fixtures = { data: FIXTURES };
    renderOverview();
    const section = await screen.findByRole("region", { name: /season overview/i });
    expect(section.textContent).not.toMatch(/41|37/);
  });

  it("season opens soon when there is no season", async () => {
    renderOverview(null);
    expect(await screen.findByText("Season opens soon")).toBeTruthy();
  });

  it("fixtures are not published yet when the season has no fixtures", async () => {
    hoisted.tables.league_fixtures = { data: [] };
    renderOverview();
    expect(await screen.findByText("Fixtures are not published yet")).toBeTruthy();
  });

  it("loading state while the fixtures are in flight", () => {
    hoisted.tables.league_fixtures = { pending: true };
    renderOverview();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
  });

  it("error state offers a retry", async () => {
    hoisted.tables.league_fixtures = { error: { message: "boom" } };
    renderOverview();
    expect(await screen.findByText(/couldn't load the season/i)).toBeTruthy();
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /try again/i }));
  });
});
