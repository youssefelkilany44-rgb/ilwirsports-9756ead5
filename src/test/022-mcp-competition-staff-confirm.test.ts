import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import competitionStaffAction from "@/lib/mcp/tools/competition-staff-action";

// 022 Phase C M3: competition_staff_action runs the real _confirm-token helper (no mock here).
const FIXTURE = "00000000-0000-4000-8000-000000000070";
const SEASON = "00000000-0000-4000-8000-000000000071";

const h = vi.hoisted(() => ({
  actorId: "staff-1",
  usedNonces: new Set<string>(),
  fixtureUpdates: [] as Array<Record<string, unknown>>,
  notifyUsers: vi.fn(async () => undefined),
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
  const settled = (value: unknown) => {
    const c: any = {
      eq: () => c,
      lt: () => c,
      then: (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
        Promise.resolve(value).then(resolve, reject),
    };
    return c;
  };
  const chain = (table: string) => {
    const c: any = {
      select: () => c,
      eq: () => c,
      lt: () => c,
      maybeSingle: async () => ({
        data:
          table === "league_fixtures"
            ? {
                id: FIXTURE,
                status: "scheduled",
                season_id: SEASON,
                home_team_id: "team-a",
                away_team_id: "team-b",
                home: { name: "Team A", captain_user_id: "cap-1" },
                away: { name: "Team B", captain_user_id: "cap-2" },
              }
            : null,
        error: null,
      }),
      update: (patch: Record<string, unknown>) => {
        h.fixtureUpdates.push({ table, ...patch });
        return settled({ error: null });
      },
      then: (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
        Promise.resolve({
          data: table === "league_teams" ? [{ captain_user_id: "cap-1" }, { captain_user_id: "cap-2" }] : [],
          error: null,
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
  h.notifyUsers.mockClear();
  h.logAdminMutation.mockClear();
});

describe("022 M3 competition_staff_action confirm token", () => {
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
});
