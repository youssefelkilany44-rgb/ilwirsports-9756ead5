import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * C3-E — the team-season MCP close (admin_close_season) is a two-step, bound close through the
 * canonical engine. The preview reports whether the close would pass, the confirm redeems a token
 * bound to the same parameters, and the override carries its reason to the engine.
 */

const SEASON = "11111111-1111-4111-8111-111111111111";
const CLEAN = {
  unplayedFixtures: 0,
  flexUnplayed: 0,
  flexDisputed: 0,
  disputedSheets: [] as Array<{ fixture_id: string; round: number | null; note: string | null }>,
  playedWithoutConfirmedSheet: 0,
  unpaidTeams: 0,
  endsAt: null,
  endDatePassed: true,
  hasMatches: true,
  isReady: true,
};
const DISPUTED = { ...CLEAN, flexDisputed: 2, isReady: false };

const h = vi.hoisted(() => ({
  readiness: null as unknown,
  closeCalls: [] as Array<Record<string, unknown>>,
  playoffTopN: 8 as number,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  requireStaff: async () => ({ ok: true, userId: "staff-1", role: "tournament_manager" }),
  guardStaffError: () => ({ isError: true }),
}));
vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseServiceRole: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { id: SEASON, name: "Spring", status: "active" }, error: null }) }),
      }),
    }),
  }),
}));
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: async () => undefined }));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (state: unknown) => JSON.stringify(state),
  issueConfirmToken: () => "tok-1",
  redeemConfirmTokens: async (_sb: unknown, args: { entries: Array<{ token: string }> }) =>
    args.entries[0].token === "tok-1" ? { ok: true } : { ok: false, code: "confirm_token_invalid" },
}));
vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => h.readiness,
}));
vi.mock("@/lib/leagues.functions", () => ({
  runLeagueSeasonClose: async (_sb: unknown, data: Record<string, unknown>) => {
    h.closeCalls.push(data);
    throw new Error("Team-league season close is temporarily paused.");
  },
}));
vi.mock("@/lib/leagues/playoff-size", () => ({
  readSeasonPlayoffTopN: async () => h.playoffTopN,
}));

import tool from "@/lib/mcp/tools/admin-close-season";

const run = (input: Record<string, unknown>) =>
  (tool as unknown as { handler: (i: unknown, c: unknown) => Promise<any> }).handler(
    { season_id: SEASON, confirm: true, ...input },
    {},
  );
const payload = (res: any) => JSON.parse(res.content[0].text);

beforeEach(() => {
  h.readiness = CLEAN;
  h.closeCalls.length = 0;
  h.playoffTopN = 8;
});

describe("admin_close_season — preview and confirm through the canonical engine", () => {
  it("previews readiness but clearly reports the global close pause", async () => {
    h.readiness = DISPUTED;
    const p = payload(await run({}));
    expect(p.mode).toBe("preview");
    expect(p.would_close).toBe(false);
    expect(p.gate_message).toContain("temporarily paused");
    expect(p.readiness_gate_message).toContain("2 disputed result(s)");
    expect(p.confirm_token).toBe("tok-1");
    expect(h.closeCalls).toHaveLength(0);
  });

  it("does not advertise a disputed season as closable even when its override is valid", async () => {
    h.readiness = DISPUTED;
    const p = payload(await run({ override_disputes: true, reason: "Captain disputed the score" }));
    expect(p.would_close).toBe(false);
    expect(p.gate_message).toContain("temporarily paused");
    expect(p.readiness_gate_message).toBeNull();
    expect(h.closeCalls).toHaveLength(0);
  });

  it("confirmation returns the actionable isolation error and performs no close audit", async () => {
    h.readiness = DISPUTED;
    const res = await run({
      override_disputes: true,
      reason: "Captain disputed the score",
      confirm_token: "tok-1",
    });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("temporarily paused");
    expect(h.closeCalls).toEqual([
      { season_id: SEASON, override: { reason: "Captain disputed the score" } },
    ]);
  });

  it("reports the season's qualifier rule as playoff_top_n and seeds that size, not a constant", async () => {
    h.playoffTopN = 4;
    const preview = payload(await run({}));
    expect(preview.playoff_top_n).toBe(4);
    const confirmed = await run({ confirm_token: "tok-1" });
    expect(confirmed.isError).toBe(true);
    expect(confirmed.content[0].text).toContain("temporarily paused");
    expect(h.closeCalls).toEqual([{ season_id: SEASON, override: null }]);
  });

  it("confirm with a token that was not issued for this close is refused before the engine runs", async () => {
    const res = await run({ confirm_token: "forged" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("confirm_token_invalid");
    expect(h.closeCalls).toHaveLength(0);
  });

  it("an override without a reason is refused before any read or close", async () => {
    const res = await run({ override_disputes: true });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("reason of at least 8 characters");
    expect(h.closeCalls).toHaveLength(0);
  });
});
