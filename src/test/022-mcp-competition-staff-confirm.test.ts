import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import competitionStaffAction from "@/lib/mcp/tools/competition-staff-action";
import { listCompetitionSeasonActionTargets } from "@/lib/leagues/competition-player-staff-actions.server";

// 022 Phase C M3: competition_staff_action runs the real _confirm-token helper (no mock here).
const FIXTURE = "00000000-0000-4000-8000-000000000070";
const SEASON = "00000000-0000-4000-8000-000000000071";
const PLAYER = "00000000-0000-4000-8000-000000000072";
const OUTSIDER = "00000000-0000-4000-8000-000000000073";

const h = vi.hoisted(() => ({
  actorId: "staff-1",
  usedNonces: new Set<string>(),
  fixtureUpdates: [] as Array<Record<string, unknown>>,
  seasonPlayers: ["00000000-0000-4000-8000-000000000072"],
  flexPlayerStatus: "active",
  flexEntryPaid: true,
  flexPlayerUpdates: [] as Array<Record<string, unknown>>,
  teamUpdates: [] as Array<Record<string, unknown>>,
  matchUpdates: [] as Array<Record<string, unknown>>,
  reports: [] as Array<Record<string, unknown>>,
  teamFixtureRows: [] as Array<Record<string, unknown>>,
  flexOpenMatchRows: [] as Array<Record<string, unknown>>,
  flexMatchUpdateFails: false,
  notifyUsers: vi.fn(async () => ({
    ok: true,
    attempted: 1,
    history: 1,
    tokens: 1,
    pushed: 1,
    emailed: 0,
    skipped: 0,
    failed: 0,
    steps: [],
  })),
  logAdminMutation: vi.fn(async () => undefined),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: h.actorId, role: "admin" })),
  guardStaffError: vi.fn((guard: { code: string; error: string }) => ({
    isError: true,
    structuredContent: { error: { code: guard.code, message: guard.error } },
  })),
}));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: h.logAdminMutation }));

vi.mock("@/lib/notify.server", () => ({ notifyUsers: h.notifyUsers }));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const chain = (table: string) => {
    const filters: Record<string, unknown> = {};
    let patch: Record<string, unknown> | null = null;
    let insertRow: Record<string, unknown> | null = null;
    let rangeStart = 0;
    let updateRecorded = false;
    const recordUpdate = () => {
      if (!patch || updateRecorded) return;
      updateRecorded = true;
      const record = { table, ...patch, filters: { ...filters } };
      if (table === "flex_players") h.flexPlayerUpdates.push(record);
      else if (table === "league_teams") h.teamUpdates.push(record);
      else if (table === "flex_matches") h.matchUpdates.push(record);
      else h.fixtureUpdates.push(record);
    };
    const c: any = {
      select: () => c,
      eq: (column: string, value: unknown) => { filters[column] = value; return c; },
      lt: () => c,
      in: (column: string, value: unknown) => { filters[column] = value; return c; },
      order: () => c,
      or: () => c,
      update: (value: Record<string, unknown>) => { patch = value; return c; },
      insert: (value: Record<string, unknown>) => {
        insertRow = value;
        if (table === "reports") h.reports.push(value);
        return c;
      },
      maybeSingle: async () => {
        recordUpdate();
        if (insertRow) return { data: { id: "report-1", ...insertRow }, error: null };
        return {
          data: patch
            ? table === "flex_players" ? { id: "flex-entry-1" } : { id: "team-1" }
            : table === "flex_players"
            ? { id: "flex-entry-1", user_id: PLAYER, season_id: SEASON, status: h.flexPlayerStatus }
            : table === "league_teams" && filters.id
              ? { id: filters.id, season_id: SEASON, captain_user_id: "cap-1", status: "confirmed", amount_cents: 5000, name: "Team A" }
              : table === "league_fixtures"
                ? {
                    id: FIXTURE,
                    status: "scheduled",
                    season_id: SEASON,
                    home_team_id: "team-a",
                    away_team_id: "team-b",
                    home: { name: "Team A", captain_user_id: "cap-1" },
                    away: { name: "Team B", captain_user_id: "cap-2" },
                  }
                : table === "league_seasons"
                  ? { id: SEASON, league_id: "00000000-0000-4000-8000-000000000074", status: "active", entry_fee_cents: 5000 }
                  : null,
          error: null,
        };
      },
      range: (from: number) => { rangeStart = from; return c; },
      then: (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
        Promise.resolve().then(() => {
          if (patch) {
            if (table === "flex_matches" && h.flexMatchUpdateFails) {
              return { data: null, error: { message: "fixture update failed" }, count: 0 };
            }
            recordUpdate();
            const updatedCount = table === "flex_matches"
              ? h.flexOpenMatchRows.filter((row) =>
                  (!Array.isArray(filters.id) || filters.id.includes(row.id)) &&
                  (!Array.isArray(filters.status) || filters.status.includes(row.status)),
                ).length
              : 1;
            return { data: table === "flex_players" ? { id: "flex-entry-1" } : null, error: null, count: updatedCount };
          }
          if (insertRow) return { data: { id: "report-1", ...insertRow }, error: null };
          return {
            data:
              table === "league_teams" && filters.id
                ? []
                : table === "league_teams"
                ? [{ id: "team-1", captain_user_id: "cap-1", name: "Team A" }, { id: "team-2", captain_user_id: "cap-2", name: "Team B" }]
                : table === "flex_players"
                  ? h.seasonPlayers.slice(rangeStart, rangeStart + 500).map((user_id, index) => ({ id: `flex-entry-${index + rangeStart + 1}`, user_id }))
                  : table === "league_team_players"
                    ? [{ user_id: "cap-1" }, { user_id: "cap-2" }]
                    : table === "profiles"
                      ? [
                          { id: PLAYER, display_name: "Current Flex player" },
                          { id: "cap-1", display_name: "Team A captain" },
                          { id: "cap-2", display_name: "Team B captain" },
                        ].filter((row) => (filters.id as string[] | undefined)?.includes(row.id))
                    : table === "order_entitlements"
                      ? h.flexEntryPaid ? [{ id: "entitlement-1", order_id: "order-1", state: "fulfilled", amount_cents: 5000 }] : []
                      : table === "flex_matches"
                        ? h.flexOpenMatchRows.filter((row) =>
                            !Array.isArray(filters.status) || filters.status.includes(row.status),
                          )
                        : table === "league_fixtures"
                          ? h.teamFixtureRows
                          : [],
            error: null,
            count:
              table === "order_entitlements" && h.flexEntryPaid ? 1
                : table === "flex_players" ? h.seasonPlayers.length
                  : table === "league_teams" ? 2
                    : table === "league_team_players" ? 2
                        : table === "flex_matches" ? h.flexOpenMatchRows.filter((row) =>
                            !Array.isArray(filters.status) || filters.status.includes(row.status),
                          ).length
                      : table === "league_fixtures" ? h.teamFixtureRows.length
                        : 0,
          };
        }).then(resolve, reject),
    };
    return c;
  };
  return {
    errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
    jsonResult: (value: unknown) => ({ structuredContent: value }),
    supabaseServiceRole: () => ({
      from: (table: string) => {
        if (table !== "mcp_confirm_token_uses") return chain(table);
        return {
          insert: async (row: { nonce: string }) => {
            if (h.usedNonces.has(row.nonce)) return { data: null, error: { code: "23505", message: "duplicate key" } };
            h.usedNonces.add(row.nonce);
            return { data: null, error: null };
          },
        };
      },
    }),
  };
});

function ctx(): ToolContext {
  return { isAuthenticated: () => true, getUserId: () => h.actorId, getToken: () => "staff-token" } as unknown as ToolContext;
}

const handler = (competitionStaffAction as unknown as { handler: (input: unknown, c: ToolContext) => Promise<any> }).handler;

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "competition-test-" + "service-" + "key");
  h.actorId = "staff-1";
  h.usedNonces = new Set();
  h.fixtureUpdates = [];
  h.flexPlayerStatus = "active";
  h.flexEntryPaid = true;
  h.flexPlayerUpdates = [];
  h.teamUpdates = [];
  h.matchUpdates = [];
  h.reports = [];
  h.teamFixtureRows = [];
  h.flexOpenMatchRows = [];
  h.flexMatchUpdateFails = false;
  h.seasonPlayers = [PLAYER];
  h.notifyUsers.mockClear();
  h.logAdminMutation.mockClear();
});

describe("022 M3 competition_staff_action confirm token", () => {
  it("lists current participants and confirmed teams from the season rows", async () => {
    const targets = await listCompetitionSeasonActionTargets(SEASON);

    expect(targets.players).toEqual([
      { userId: PLAYER, displayName: "Current Flex player" },
      { userId: "cap-1", displayName: "Team A captain" },
      { userId: "cap-2", displayName: "Team B captain" },
    ]);
    expect(targets.flexPlayers).toEqual([
      { entryId: "flex-entry-1", userId: PLAYER, displayName: "Current Flex player" },
    ]);
    expect(targets.teams).toEqual([
      { teamId: "team-1", name: "Team A" },
      { teamId: "team-2", name: "Team B" },
    ]);
  });

  it("voids a fixture once on confirm and refuses a replay with confirm_token_used", async () => {
    const input = { action: "void_fixture", fixture_id: FIXTURE, reason: "Duplicate fixture entered by mistake" };
    const preview: any = await handler({ action: "void_fixture", fixture_id: FIXTURE }, ctx());
    const token = preview.structuredContent.confirm_token;
    expect(token.split(".")).toHaveLength(6);

    const first: any = await handler({ ...input, confirm_token: token }, ctx());
    expect(first.isError).toBeFalsy();
    expect(first.structuredContent.voided).toBe(true);
    expect(h.fixtureUpdates.filter((u) => u.table === "league_fixtures")).toHaveLength(1);

    const replay: any = await handler({ ...input, confirm_token: token }, ctx());
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(h.fixtureUpdates).toHaveLength(1);
  });

  it("refuses a void token minted for another staff member before any write", async () => {
    const preview: any = await handler({ action: "void_fixture", fixture_id: FIXTURE }, ctx());
    const token = preview.structuredContent.confirm_token;
    h.actorId = "staff-2";

    const res: any = await handler(
      { action: "void_fixture", fixture_id: FIXTURE, reason: "Duplicate fixture entered by mistake", confirm_token: token },
      ctx(),
    );

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(h.fixtureUpdates).toHaveLength(0);
    expect(h.notifyUsers).not.toHaveBeenCalled();
  });

  it("notifies captains once on confirm and refuses a replayed notify token", async () => {
    const preview: any = await handler({ action: "notify_captains", season_id: SEASON }, ctx());
    const token = preview.structuredContent.confirm_token;
    const input = { action: "notify_captains", season_id: SEASON, message: "Kick-off moved to 9 pm", confirm_token: token };

    const first: any = await handler(input, ctx());
    expect(first.isError).toBeFalsy();
    expect(h.notifyUsers).toHaveBeenCalledTimes(1);

    const replay: any = await handler(input, ctx());
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(h.notifyUsers).toHaveBeenCalledTimes(1);
  });

  it("messages exactly one current season player with a reason after confirmation", async () => {
    const input = {
      action: "message_player",
      season_id: SEASON,
      target_user_id: PLAYER,
      message: "Training moves to court two.",
      reason: "The original court is closed for repairs.",
    };
    const preview: any = await handler(input, ctx());
    expect(preview.structuredContent.target_user_id).toBe(PLAYER);
    expect(preview.structuredContent.recipients).toBe(1);

    const result: any = await handler({ ...input, confirm_token: preview.structuredContent.confirm_token }, ctx());
    expect(result.isError).toBeFalsy();
    expect(h.notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [PLAYER],
        event: "league_staff_player_message",
        category: "messages",
        body: expect.stringContaining("The original court is closed for repairs."),
      }),
    );
  });

  it("refuses to message a user who is not a player in the season", async () => {
    const input = {
      action: "message_player",
      season_id: SEASON,
      target_user_id: OUTSIDER,
      message: "Training moves to court two.",
      reason: "The original court is closed for repairs.",
    };
    const result: any = await handler(input, ctx());
    expect(result.isError).toBe(true);
    expect(h.notifyUsers).not.toHaveBeenCalled();
    expect(h.logAdminMutation).not.toHaveBeenCalled();
  });

  it("messages the deduplicated current season audience and invalidates a stale audience token", async () => {
    const input = {
      action: "message_season",
      season_id: SEASON,
      message: "The first fixture starts at 8 pm.",
      reason: "The venue confirmed a later opening time.",
    };
    const preview: any = await handler(input, ctx());
    expect(preview.structuredContent.recipients).toBe(3);
    const sent: any = await handler(
      { ...input, confirm_token: preview.structuredContent.confirm_token },
      ctx(),
    );
    expect(sent.isError).toBeFalsy();
    expect(h.notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [PLAYER, "cap-1", "cap-2"],
        event: "league_staff_season_message",
      }),
    );

    h.notifyUsers.mockClear();
    h.logAdminMutation.mockClear();
    const stalePreview: any = await handler(input, ctx());
    h.seasonPlayers = [OUTSIDER];
    const stale: any = await handler(
      { ...input, confirm_token: stalePreview.structuredContent.confirm_token },
      ctx(),
    );
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.notifyUsers).not.toHaveBeenCalled();
    expect(h.logAdminMutation).not.toHaveBeenCalled();
  });

  it("asks whether a paid flex entry has a refund owed, then withdraws without moving money", async () => {
    h.flexOpenMatchRows = [
      { id: "match-proposed", status: "proposed" },
      { id: "match-played", status: "confirmed" },
      { id: "match-disputed", status: "disputed" },
    ];
    const input = {
      action: "remove_player",
      season_id: SEASON,
      target_user_id: PLAYER,
      reason: "Repeated conduct rule violations.",
    };
    const question: any = await handler(input, ctx());
    expect(question.structuredContent.question).toMatch(/refund owed/i);
    expect(h.flexPlayerUpdates).toHaveLength(0);
    expect(h.matchUpdates).toHaveLength(0);

    const preview: any = await handler({ ...input, refund_owed: true }, ctx());
    expect(preview.structuredContent.refund_owed).toBe(true);
    const result: any = await handler(
      { ...input, refund_owed: true, confirm_token: preview.structuredContent.confirm_token },
      ctx(),
    );
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.removed).toBe(true);
    expect(result.structuredContent.refund.money_moved).toBe(false);
    expect(h.flexPlayerUpdates).toHaveLength(1);
    expect(h.flexPlayerUpdates[0]).toMatchObject({ status: "withdrawn", filters: { id: "flex-entry-1", status: "active" } });
    expect(h.matchUpdates).toHaveLength(1);
    expect(h.matchUpdates[0]).toMatchObject({ status: "void", filters: { id: ["match-proposed"], status: ["proposed", "accepted"] } });
    expect(h.notifyUsers).toHaveBeenCalledWith(expect.objectContaining({ userIds: [PLAYER], event: "league_staff_player_removed" }));
  });

  it("files a two-step player report only for a current season player", async () => {
    const input = {
      action: "report_player",
      season_id: SEASON,
      target_user_id: PLAYER,
      reason: "Repeated abusive conduct reported by multiple participants.",
    };
    const preview: any = await handler(input, ctx());
    const result: any = await handler({ ...input, confirm_token: preview.structuredContent.confirm_token }, ctx());
    expect(result.isError).toBeFalsy();
    expect(h.reports).toHaveLength(1);
    expect(h.reports[0]).toMatchObject({ reporter_id: "staff-1", target_type: "user", target_id: PLAYER });

    h.reports = [];
    const outsider: any = await handler({ ...input, target_user_id: OUTSIDER }, ctx());
    expect(outsider.isError).toBe(true);
    expect(outsider.structuredContent.error.code).toBe("not_a_season_player");
    expect(h.reports).toHaveLength(0);
  });

  it("asks for the refund decision before withdrawing a paid team and never changes payments", async () => {
    const input = {
      action: "remove_team",
      team_id: "team-1",
      reason: "Repeated roster conduct violations.",
    };
    const question: any = await handler(input, ctx());
    expect(question.structuredContent.question).toMatch(/refund owed/i);
    expect(h.teamUpdates).toHaveLength(0);

    const preview: any = await handler({ ...input, refund_owed: false }, ctx());
    const result: any = await handler(
      { ...input, refund_owed: false, confirm_token: preview.structuredContent.confirm_token },
      ctx(),
    );
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.removed).toBe(true);
    expect(result.structuredContent.refund).toMatchObject({ owed: false, money_moved: false });
    expect(h.teamUpdates).toHaveLength(1);
    expect(h.teamUpdates[0]).toMatchObject({ status: "withdrawn", filters: { id: "team-1", status: "confirmed" } });
    expect(h.notifyUsers).toHaveBeenCalledWith(expect.objectContaining({
      userIds: ["cap-1", "cap-2"],
      event: "league_staff_team_removed",
    }));
  });

  it("refuses team withdrawal while scheduled or played fixture history remains", async () => {
    h.teamFixtureRows = [{ id: "fixture-history", status: "played" }];
    const result: any = await handler({
      action: "remove_team",
      team_id: "team-1",
      reason: "Repeated roster conduct violations.",
      refund_owed: false,
    }, ctx());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("remove_team_refused");
    expect(h.teamUpdates).toHaveLength(0);
    expect(h.notifyUsers).not.toHaveBeenCalled();
  });

  it("does not mutate an entry when the required audit write fails", async () => {
    const input = {
      action: "remove_player",
      season_id: SEASON,
      target_user_id: PLAYER,
      reason: "Repeated conduct rule violations.",
      refund_owed: false,
    };
    const preview: any = await handler(input, ctx());
    h.logAdminMutation.mockRejectedValueOnce(new Error("audit unavailable"));
    const result: any = await handler({ ...input, confirm_token: preview.structuredContent.confirm_token }, ctx());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("audit_failed");
    expect(h.flexPlayerUpdates).toHaveLength(0);
    expect(h.matchUpdates).toHaveLength(0);
    expect(h.notifyUsers).not.toHaveBeenCalled();
  });

  it("still sends the removal reason when an open-match void needs staff review", async () => {
    h.flexOpenMatchRows = [{ id: "match-proposed", status: "proposed" }];
    h.flexMatchUpdateFails = true;
    const input = {
      action: "remove_player",
      season_id: SEASON,
      target_user_id: PLAYER,
      reason: "Repeated conduct rule violations.",
      refund_owed: false,
    };
    const preview: any = await handler(input, ctx());
    const result: any = await handler({ ...input, confirm_token: preview.structuredContent.confirm_token }, ctx());
    expect(result.structuredContent.removed).toBe(true);
    expect(result.structuredContent.matches_voided).toBe(false);
    expect(h.notifyUsers).toHaveBeenCalledWith(expect.objectContaining({
      userIds: [PLAYER],
      body: expect.stringContaining("Repeated conduct rule violations."),
    }));
  });

  it("paginates the complete current season audience instead of silently truncating at one page", async () => {
    h.seasonPlayers = Array.from({ length: 501 }, (_, i) => `player-${i.toString().padStart(3, "0")}`);
    const preview: any = await handler({
      action: "message_season",
      season_id: SEASON,
      message: "The fixture begins at the north court.",
      reason: "The venue assigned a court change.",
    }, ctx());
    expect(preview.structuredContent.recipients).toBe(503);
  });
});
