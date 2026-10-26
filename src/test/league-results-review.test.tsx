/* eslint-disable @typescript-eslint/no-explicit-any -- the supabase mock mirrors the loose chained client shape */
/**
 * Spec 024 US3 (T027, FR-020, FR-021, SC-006, SC-009): staff results review (stage 4) and disputes
 * (stage 5). Every decision goes through league_staff_decide_sheet (T029) with a reason of at least
 * 8 characters, validated live. States: loading, error (with retry), "Nothing to review",
 * "No open disputes", success, and a server refusal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const db = vi.hoisted(() => ({
  tables: {} as Record<string, any>,
  pending: false,
  rpc: vi.fn(),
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
        if (db.pending) return new Promise(() => undefined).then(resolve, reject);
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
      rpc: (...args: unknown[]) => db.rpc(...args),
    },
  };
});

import { ResultsReview } from "@/components/leagues/admin/ResultsReview";
import { Disputes } from "@/components/leagues/admin/Disputes";
import { actionsFor, buildAmendPayload, sheetsForMode, type SheetFixture } from "@/components/leagues/admin/ResultsReview";

const LEAGUE = "league-1";
const REASON = "Scorer confirmed on the video";

const fixtures = [
  {
    id: "f-1", season_id: "s-1", round: 1, status: "played", sheet_status: "pending_confirm",
    home_score: 2, away_score: 1, home_team_id: "t-home", away_team_id: "t-away",
    home: { name: "Lions" }, away: { name: "Tigers" }, sheet_dispute_note: null,
  },
  {
    id: "f-2", season_id: "s-1", round: 2, status: "played", sheet_status: "disputed",
    home_score: 1, away_score: 0, home_team_id: "t-home", away_team_id: "t-away",
    home: { name: "Lions" }, away: { name: "Tigers" }, sheet_dispute_note: "Goal was off the other player.",
  },
  {
    id: "f-3", season_id: "s-1", round: 3, status: "scheduled", sheet_status: "draft",
    home_score: null, away_score: null, home_team_id: "t-home", away_team_id: "t-away",
    home: { name: "Lions" }, away: { name: "Tigers" }, sheet_dispute_note: null,
  },
];

function seedHappy() {
  db.pending = false;
  db.tables = {
    league_seasons: [{ id: "s-1", league_id: LEAGUE }],
    league_fixtures: fixtures,
    league_match_events: [
      { id: "e-1", fixture_id: "f-1", team_id: "t-home", user_id: "u-amir", kind: "goal", minute: 44, note: null },
    ],
    league_fixture_squads: [
      { fixture_id: "f-1", team_id: "t-home", user_id: "u-amir" },
      { fixture_id: "f-1", team_id: "t-away", user_id: "u-zul" },
      { fixture_id: "f-2", team_id: "t-home", user_id: "u-amir" },
      { fixture_id: "f-2", team_id: "t-away", user_id: "u-zul" },
    ],
    profiles: [
      { id: "u-amir", display_name: "Amir" },
      { id: "u-zul", display_name: "Zul" },
    ],
  };
}

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  seedHappy();
  db.rpc.mockReset();
  db.rpc.mockResolvedValue({ data: { ok: true, sheet_status: "confirmed", fixture_status: "played" }, error: null });
});

afterEach(() => cleanup());

const sample = (over: Partial<SheetFixture>): SheetFixture => ({
  id: "x", round: 1, status: "played", sheet_status: "pending_confirm",
  home_score: 1, away_score: 0, home_team_id: "t-home", away_team_id: "t-away",
  home_name: "Lions", away_name: "Tigers", sheet_dispute_note: null, ...over,
});

describe("pure decision helpers (T027)", () => {
  it("keeps played fixtures for review and disputed sheets for disputes", () => {
    const rows = [sample({ id: "a" }), sample({ id: "b", status: "scheduled", sheet_status: "draft" }), sample({ id: "c", sheet_status: "disputed" })];
    expect(sheetsForMode(rows, "review").map((r) => r.id)).toEqual(["a", "c"]);
    expect(sheetsForMode(rows, "disputes").map((r) => r.id)).toEqual(["c"]);
  });

  it("offers confirm only while a sheet is not yet confirmed; disputes offer uphold", () => {
    expect(actionsFor("review", sample({ sheet_status: "pending_confirm" }))).toEqual(["confirm", "amend", "void"]);
    expect(actionsFor("review", sample({ sheet_status: "confirmed" }))).toEqual(["amend", "void"]);
    expect(actionsFor("disputes", sample({ sheet_status: "disputed" }))).toEqual(["uphold", "amend", "void"]);
  });

  it("builds an amend payload and refuses a minute of 201, a player left blank, and a score of 100", () => {
    const ok = buildAmendPayload({
      homeScore: "3",
      awayScore: "0",
      rows: [{ key: 1, side: "home", userId: "u-amir", kind: "goal", minute: "", note: "  " }],
    });
    expect(ok).toEqual({
      ok: true,
      value: { home_score: 3, away_score: 0, events: [{ side: "home", user_id: "u-amir", kind: "goal", minute: null, note: null }] },
    });

    const badMinute = buildAmendPayload({
      homeScore: "1", awayScore: "0",
      rows: [{ key: 1, side: "home", userId: "u-amir", kind: "goal", minute: "201", note: "" }],
    });
    expect(badMinute.ok).toBe(false);

    const noPlayer = buildAmendPayload({
      homeScore: "1", awayScore: "0",
      rows: [{ key: 1, side: "home", userId: "", kind: "goal", minute: "", note: "" }],
    });
    expect(noPlayer.ok).toBe(false);

    expect(buildAmendPayload({ homeScore: "100", awayScore: "0", rows: [] }).ok).toBe(false);
  });
});

describe("results review (stage 4)", () => {
  it("shows a loading status while the sheets load", async () => {
    db.pending = true;
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    expect(await screen.findByRole("status")).toHaveTextContent(/loading sheets/i);
  });

  it("shows an error alert with a retry that recovers", async () => {
    db.tables.league_seasons = { error: { message: "network down" } };
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load the sheets/i);

    seedHappy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("list", { name: /matches to review/i })).toBeInTheDocument();
  });

  it("shows 'Nothing to review' when no played match is waiting", async () => {
    db.tables.league_fixtures = [fixtures[2]];
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    expect(await screen.findByText("Nothing to review")).toBeInTheDocument();
  });

  it("opens a played match and shows its recorded events", async () => {
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 1: Lions/ }));
    const panel = await screen.findByRole("region", { name: /Round 1: Lions/ });
    expect(within(panel).getByText(/Amir/)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Confirm sheet" })).toBeInTheDocument();
  });

  it("keeps the decision disabled while the reason is 7 characters, and validates it live", async () => {
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 1: Lions/ }));
    const reason = screen.getByLabelText(/reason for this decision/i);
    const confirm = screen.getByRole("button", { name: "Confirm sheet" });

    await user.type(reason, "abcdefg");
    expect(screen.getByText("The reason must be at least 8 characters.")).toBeInTheDocument();
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(confirm).toBeDisabled();

    await user.type(reason, "h");
    expect(screen.queryByText("The reason must be at least 8 characters.")).not.toBeInTheDocument();
    expect(reason).toHaveAttribute("aria-invalid", "false");
    expect(confirm).toBeEnabled();
  });

  it("confirms through the RPC with the trimmed reason and reports success", async () => {
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 1: Lions/ }));
    await user.type(screen.getByLabelText(/reason for this decision/i), `  ${REASON}  `);
    await user.click(screen.getByRole("button", { name: "Confirm sheet" }));

    expect(db.rpc).toHaveBeenCalledWith("league_staff_decide_sheet", {
      p_fixture_id: "f-1",
      p_action: "confirm",
      p_reason: REASON,
      p_events: null,
    });
    expect(await screen.findByText(/Sheet confirmed/)).toBeInTheDocument();
  });

  it("shows the server refusal in an alert and reports no success", async () => {
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: "You cannot decide this score sheet" } });
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 1: Lions/ }));
    await user.type(screen.getByLabelText(/reason for this decision/i), REASON);
    await user.click(screen.getByRole("button", { name: "Confirm sheet" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("You cannot decide this score sheet");
    expect(screen.queryByText(/Sheet confirmed/)).not.toBeInTheDocument();
  });

  it("amends: sends the scores and the event list, and blocks a minute of 201 before any call", async () => {
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 1: Lions/ }));
    await user.type(screen.getByLabelText(/reason for this decision/i), REASON);
    await user.click(screen.getByRole("button", { name: "Amend sheet" }));

    const minute = await screen.findByLabelText(/event 1 minute/i);
    await user.clear(minute);
    await user.type(minute, "201");
    await user.click(screen.getByRole("button", { name: "Save amendment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/between|0 to 200/i);
    expect(db.rpc).not.toHaveBeenCalled();

    await user.clear(minute);
    await user.type(minute, "44");
    const homeScore = screen.getByLabelText(/home score/i);
    await user.clear(homeScore);
    await user.type(homeScore, "3");
    await user.click(screen.getByRole("button", { name: "Save amendment" }));

    expect(db.rpc).toHaveBeenCalledWith("league_staff_decide_sheet", {
      p_fixture_id: "f-1",
      p_action: "amend",
      p_reason: REASON,
      p_events: {
        home_score: 3,
        away_score: 1,
        events: [{ side: "home", user_id: "u-amir", kind: "goal", minute: 44, note: null }],
      },
    });
  });

  it("voids the match through the RPC with the reason", async () => {
    renderWithClient(<ResultsReview leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 1: Lions/ }));
    await user.type(screen.getByLabelText(/reason for this decision/i), "Pitch flooded before kick-off");
    await user.click(screen.getByRole("button", { name: "Void match" }));

    expect(db.rpc).toHaveBeenCalledWith("league_staff_decide_sheet", {
      p_fixture_id: "f-1",
      p_action: "void",
      p_reason: "Pitch flooded before kick-off",
      p_events: null,
    });
  });
});

describe("disputes (stage 5)", () => {
  it("shows 'No open disputes' when nothing is disputed", async () => {
    db.tables.league_fixtures = [fixtures[0]];
    renderWithClient(<Disputes leagueId={LEAGUE} />);
    expect(await screen.findByText("No open disputes")).toBeInTheDocument();
  });

  it("shows the captain's dispute note and offers uphold, amend and void", async () => {
    renderWithClient(<Disputes leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 2: Lions/ }));
    expect(await screen.findByText("Goal was off the other player.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Uphold submitted sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Amend sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Void match" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm sheet" })).not.toBeInTheDocument();
  });

  it("upholds a dispute through the RPC and reports it", async () => {
    renderWithClient(<Disputes leagueId={LEAGUE} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Round 2: Lions/ }));
    await user.type(screen.getByLabelText(/reason for this decision/i), "Captains agree the note is right");
    await user.click(screen.getByRole("button", { name: "Uphold submitted sheet" }));

    expect(db.rpc).toHaveBeenCalledWith("league_staff_decide_sheet", {
      p_fixture_id: "f-2",
      p_action: "uphold",
      p_reason: "Captains agree the note is right",
      p_events: null,
    });
    expect(await screen.findByText(/Dispute upheld/)).toBeInTheDocument();
  });
});

describe("mounted by the League Admin shell (T027, T040)", () => {
  it("mounts the results and disputes panels for editable stages only", async () => {
    const { LeagueAdminShell } = await import("@/components/leagues/admin/LeagueAdminShell");
    const { LocaleStoreProvider } = await import("@/lib/i18n");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const stages = [
      { key: "setup", count: 1, access: "read_only", reason: "no_grant_for_stage" },
      { key: "teams", count: 2, access: "read_only", reason: "no_grant_for_stage" },
      { key: "fixtures", count: 3, access: "read_only", reason: "no_grant_for_stage" },
      { key: "results", count: 2, access: "editable", reason: null },
      { key: "disputes", count: 1, access: "editable", reason: null },
      { key: "media", count: null, access: "read_only", reason: "no_grant_for_stage" },
      { key: "close", count: null, access: "read_only", reason: "no_grant_for_stage" },
    ] as const;
    render(
      <LocaleStoreProvider initial="en">
        <QueryClientProvider client={client}>
          <LeagueAdminShell
            leagueName="Sunday League"
            hasAccess
            stages={[...stages]}
            loading={false}
            error={null}
            leagueId={LEAGUE}
          />
        </QueryClientProvider>
      </LocaleStoreProvider>,
    );

    const results = document.querySelector('[data-stage="results"]') as HTMLElement;
    const disputes = document.querySelector('[data-stage="disputes"]') as HTMLElement;
    const setup = document.querySelector('[data-stage="setup"]') as HTMLElement;
    expect(await within(results).findByRole("list", { name: /matches to review/i })).toBeInTheDocument();
    expect(await within(disputes).findByRole("list", { name: /disputed sheets/i })).toBeInTheDocument();
    // Read-only stages mount no review panel.
    expect(within(setup).queryByRole("list", { name: /matches to review/i })).toBeNull();
    expect(within(setup).queryByRole("list", { name: /disputed sheets/i })).toBeNull();
  });
});
