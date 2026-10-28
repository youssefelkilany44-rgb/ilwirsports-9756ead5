/* eslint-disable @typescript-eslint/no-explicit-any -- the supabase mock mirrors the loose chained client shape */
/**
 * Spec 024 T033 (FR-014, FR-015, FR-038, SC-009): the season leaders on the scorers tab (top five each,
 * "View all") and the full View all page. Confirmed events only; the MVP board counts decided per-match
 * wins, never raw votes. States: loading, error, signed out, "Leaders appear after the first recorded event".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const db = vi.hoisted(() => ({
  tables: {} as Record<string, any>,
  signedIn: true,
}));

vi.mock("@/integrations/supabase/client", () => {
  function chain(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    const c: any = {
      select: () => c,
      order: () => c,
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
  return {
    supabase: {
      from: (table: string) => chain(table),
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: db.signedIn ? { user: { id: "viewer" } } : null } }),
      },
    },
  };
});

// The route module calls createFileRoute at load; Link renders a plain anchor that carries its target.
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ ...options, useParams: () => ({}) }),
  Link: ({ to, params, hash, children, className }: any) => (
    <a
      href={`${to}${params?.leagueId ? `[${params.leagueId}]` : ""}${hash ? `#${hash}` : ""}`}
      className={className}
    >
      {children}
    </a>
  ),
}));

import { LeaderBoards } from "@/components/leagues/LeaderBoards";
import { LeadersPage } from "@/routes/leagues.$leagueId.leaders";

const LEAGUE = "league-1";
const SEASON = "s-1";

const fixtures = [
  { id: "f-1", season_id: SEASON, status: "played", sheet_status: "confirmed" },
  { id: "f-2", season_id: SEASON, status: "played", sheet_status: "pending_confirm" },
  { id: "f-3", season_id: SEASON, status: "void", sheet_status: "confirmed" },
];

const profiles = [
  { id: "u-a", display_name: "Aisyah" },
  { id: "u-b", display_name: "Bella" },
  { id: "u-c", display_name: "Chen" },
  { id: "u-d", display_name: "Dina" },
  { id: "u-e", display_name: "Erin" },
  { id: "u-z", display_name: "Zed" },
];

const ev = (fixture_id: string, user_id: string, kind: string) => ({ fixture_id, user_id, kind });

function seedBase() {
  db.signedIn = true;
  db.tables = {
    league_seasons: [{ id: SEASON, league_id: LEAGUE, created_at: "2026-10-01T00:00:00Z" }],
    league_fixtures: fixtures,
    league_match_events: [
      ev("f-1", "u-a", "goal"), ev("f-1", "u-a", "goal"), ev("f-1", "u-a", "goal"),
      ev("f-1", "u-b", "goal"), ev("f-1", "u-b", "goal"),
      ev("f-1", "u-c", "goal"), ev("f-1", "u-c", "goal"),
      ev("f-1", "u-d", "goal"),
      ev("f-1", "u-a", "assist"),
      ev("f-1", "u-b", "yellow"), ev("f-1", "u-b", "yellow"),
      // Pending and void fixtures never count.
      ev("f-2", "u-e", "goal"),
      ev("f-3", "u-z", "goal"),
    ],
    // Four votes for Aisyah and one for Bella on f-1: one decided win for Aisyah, never four.
    league_mvp_votes: [
      { fixture_id: "f-1", candidate_user_id: "u-a", created_at: "2026-10-20T10:00:00Z" },
      { fixture_id: "f-1", candidate_user_id: "u-a", created_at: "2026-10-20T10:01:00Z" },
      { fixture_id: "f-1", candidate_user_id: "u-a", created_at: "2026-10-20T10:02:00Z" },
      { fixture_id: "f-1", candidate_user_id: "u-a", created_at: "2026-10-20T10:03:00Z" },
      { fixture_id: "f-1", candidate_user_id: "u-b", created_at: "2026-10-20T10:04:00Z" },
      { fixture_id: "f-2", candidate_user_id: "u-c", created_at: "2026-10-20T10:05:00Z" },
    ],
    profiles,
  };
}

function renderWith(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function board(title: string): HTMLElement {
  return screen.getByRole("heading", { name: title }).closest("section") as HTMLElement;
}

function rowTexts(section: HTMLElement): string[] {
  return within(section)
    .getAllByRole("listitem")
    .map((li) => (li.textContent ?? "").replace(/\s+/g, ""));
}

beforeEach(() => seedBase());
afterEach(() => cleanup());

describe("season leaders on the scorers tab (T033)", () => {
  it("shows the four boards and the MVP board, each with ranks and equal-rank ties", async () => {
    renderWith(<LeaderBoards leagueId={LEAGUE} seasonId={SEASON} mode="top" />);

    // Aisyah 3 (rank 1); Bella 2 and Chen 2 (rank 2, tied); Dina 1 (rank 4). Erin (pending) and Zed (void) absent.
    expect(await screen.findByRole("heading", { name: "Top scorers" })).toBeInTheDocument();
    expect(rowTexts(board("Top scorers"))).toEqual(["1Aisyah3", "2Bella2", "2Chen2", "4Dina1"]);
    expect(screen.queryByText("Erin")).not.toBeInTheDocument();
    expect(screen.queryByText("Zed")).not.toBeInTheDocument();

    expect(rowTexts(board("Top assists"))).toEqual(["1Aisyah1"]);
    expect(rowTexts(board("Yellow cards"))).toEqual(["1Bella2"]);
    expect(within(board("Red cards")).getByText("No red cards recorded yet.")).toBeInTheDocument();
  });

  it("counts one decided MVP win per match, never the four raw votes", async () => {
    renderWith(<LeaderBoards leagueId={LEAGUE} seasonId={SEASON} mode="top" />);

    expect(await screen.findByRole("heading", { name: "Most MVP awards" })).toBeInTheDocument();
    // f-1 decided for Aisyah: one award. f-2 is pending, so Chen's vote there is not an award.
    expect(rowTexts(board("Most MVP awards"))).toEqual(["1Aisyah1"]);
    expect(within(board("Most MVP awards")).queryByText("Chen")).toBeNull();
  });

  it("shows five per board with a View all link to the leaders page for each board", async () => {
    renderWith(<LeaderBoards leagueId={LEAGUE} seasonId={SEASON} mode="top" />);
    await screen.findByRole("heading", { name: "Top scorers" });

    const links = screen.getAllByRole("link", { name: "View all" });
    expect(links).toHaveLength(5);
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("/leagues/$leagueId/leaders"));
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("#leaders-goal"));
  });

  it("shows 'Leaders appear after the first recorded event' when nothing is recorded yet", async () => {
    db.tables.league_match_events = [];
    db.tables.league_mvp_votes = [];
    renderWith(<LeaderBoards leagueId={LEAGUE} seasonId={SEASON} mode="top" />);
    expect(await screen.findByText("Leaders appear after the first recorded event")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Top scorers" })).not.toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in, and shows no board", async () => {
    db.signedIn = false;
    renderWith(<LeaderBoards leagueId={LEAGUE} seasonId={SEASON} mode="top" />);
    expect(await screen.findByText("Sign in to see the season leaders.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Top scorers" })).not.toBeInTheDocument();
  });

  it("shows an error alert when the leaders cannot be read", async () => {
    db.tables.league_match_events = { error: { message: "read failed" } };
    renderWith(<LeaderBoards leagueId={LEAGUE} seasonId={SEASON} mode="top" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/leaders could not load/i);
  });
});

describe("the View all page (T033)", () => {
  it("shows every ranked player, not only the top five", async () => {
    // Six distinct counts: six players on the goals board. Top five shows five; View all shows six.
    db.tables.league_match_events = ["P1", "P2", "P3", "P4", "P5", "P6"].flatMap((name, i) =>
      Array.from({ length: 6 - i }, () => ({ fixture_id: "f-1", user_id: `u-${name}`, kind: "goal" })),
    );
    db.tables.profiles = ["P1", "P2", "P3", "P4", "P5", "P6"].map((name) => ({ id: `u-${name}`, display_name: name }));
    db.tables.league_mvp_votes = [];

    renderWith(<LeadersPage leagueId={LEAGUE} />);
    const goals = await screen.findByRole("heading", { name: "Top scorers" });
    const section = goals.closest("section") as HTMLElement;
    expect(within(section).getAllByRole("listitem")).toHaveLength(6);
    expect(within(section).queryByRole("link", { name: "View all" })).toBeNull();
  });
});

describe("the leaders board reaches the dedicated View all route", () => {
  it("links to /leagues/$leagueId/leaders and the route tree contains it", () => {
    const board = readFileSync("src/components/leagues/LeaderBoards.tsx", "utf8");
    expect(board).toContain('to="/leagues/$leagueId/leaders"');
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    expect(tree).toContain("'/leagues/$leagueId/leaders'");
  });
});
