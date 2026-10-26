/* eslint-disable @typescript-eslint/no-explicit-any -- the supabase mock mirrors the loose chained client shape */
/**
 * Spec 024 T034 (FR-008, FR-034, SC-009): the team page content. Squad shows display names only (no
 * ids, contacts or profile data); results are confirmed played fixtures only. States: loading, error,
 * "No squad yet", "No results yet", and success. The captain block stays in the route, outside this.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const db = vi.hoisted(() => ({ tables: {} as Record<string, any> }));

vi.mock("@/integrations/supabase/client", () => {
  function chain(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    const c: any = {
      select: () => c,
      order: () => c,
      or: () => c,
      eq: (col: string, val: unknown) => {
        filters.push((row) => row[col] === val);
        return c;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((row) => vals.includes(row[col]));
        return c;
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
        const source = db.tables[table] ?? [];
        if (!Array.isArray(source)) {
          return Promise.resolve({ data: null, error: source.error }).then(resolve, reject);
        }
        const data = source.filter((row: any) => filters.every((f) => f(row)));
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return c;
  }
  return { supabase: { from: (table: string) => chain(table) } };
});

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

vi.mock("@/lib/league-roster.functions", () => ({
  listTeamRoster: vi.fn(),
}));

import { listTeamRoster } from "@/lib/league-roster.functions";
import { TeamSquadAndResults } from "@/components/leagues/TeamSquadAndResults";

const TEAM = "t-lions";
const OTHER = "t-tigers";

const fixtures = [
  {
    id: "f-1", round: 1, status: "played", sheet_status: "confirmed", home_score: 2, away_score: 1,
    home_team_id: TEAM, away_team_id: OTHER, home: { name: "Lions" }, away: { name: "Tigers" },
  },
  {
    id: "f-2", round: 2, status: "played", sheet_status: "pending_confirm", home_score: 4, away_score: 0,
    home_team_id: OTHER, away_team_id: TEAM, home: { name: "Tigers" }, away: { name: "Lions" },
  },
  {
    id: "f-3", round: 3, status: "scheduled", sheet_status: "draft", home_score: null, away_score: null,
    home_team_id: TEAM, away_team_id: OTHER, home: { name: "Lions" }, away: { name: "Tigers" },
  },
];

const roster = {
  players: [
    { id: "r-1", user_id: "u-amir", shirt_number: 9, position: "FW", profiles: { display_name: "Amir", avatar_url: null } },
    { id: "r-2", user_id: "u-zul", shirt_number: 4, position: "DF", profiles: { display_name: null, avatar_url: null } },
  ],
};

function renderWith(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  db.tables = { league_fixtures: fixtures };
  vi.mocked(listTeamRoster).mockReset();
  vi.mocked(listTeamRoster).mockResolvedValue(roster as any);
});

afterEach(() => cleanup());

describe("team page content (T034)", () => {
  it("lists the squad by display name only, with a placeholder for a player without one", async () => {
    renderWith(<TeamSquadAndResults teamId={TEAM} />);
    const squad = await screen.findByRole("list", { name: "Squad" });
    expect(within(squad).getByText("Amir")).toBeInTheDocument();
    expect(within(squad).getByText("Player")).toBeInTheDocument();
    // Display names only: no user ids, shirt-level profile fields or contact data are rendered.
    expect(squad.textContent).not.toMatch(/u-amir|u-zul|avatar|@/);
  });

  it("shows 'No squad yet' when the team has no players", async () => {
    vi.mocked(listTeamRoster).mockResolvedValue({ players: [] } as any);
    renderWith(<TeamSquadAndResults teamId={TEAM} />);
    expect(await screen.findByText("No squad yet")).toBeInTheDocument();
  });

  it("lists only confirmed played results, with the team's own result word", async () => {
    renderWith(<TeamSquadAndResults teamId={TEAM} />);
    const results = await screen.findByRole("list", { name: "Results" });
    const items = within(results).getAllByRole("listitem");
    // f-1: Lions 2-1 Tigers, a win for Lions. f-2 is pending and f-3 is not played: both absent.
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Round 1");
    expect(items[0]).toHaveTextContent("Lions 2 — 1 Tigers");
    expect(items[0]).toHaveTextContent("Won");
    expect(screen.queryByText(/Round 2/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Round 3/)).not.toBeInTheDocument();
  });

  it("shows 'No results yet' when no confirmed match exists", async () => {
    db.tables = { league_fixtures: [fixtures[1], fixtures[2]] };
    renderWith(<TeamSquadAndResults teamId={TEAM} />);
    expect(await screen.findByText("No results yet")).toBeInTheDocument();
  });

  it("shows a loading status while the squad loads", async () => {
    vi.mocked(listTeamRoster).mockReturnValue(new Promise(() => undefined) as any);
    renderWith(<TeamSquadAndResults teamId={TEAM} />);
    // Both the squad and the results read are pending here, so two status regions are expected.
    const statuses = await screen.findAllByRole("status");
    expect(statuses[0]).toHaveTextContent(/loading the squad/i);
  });

  it("shows an error alert when the squad cannot be read", async () => {
    vi.mocked(listTeamRoster).mockRejectedValue(new Error("boom"));
    renderWith(<TeamSquadAndResults teamId={TEAM} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/squad could not load/i);
  });
});
