/**
 * Phase D lane D6 — admin_season_close_readiness must see FLEX matches.
 *
 * Live evidence (2026-10-20, SELECT only): season d5fb560d… is a flex season with
 * flex_matches status = proposed (2) and confirmed (2) and void (5), and 0 league_fixtures.
 * The tool read league_fixtures only, so it reported READY with fixture_count 0.
 *
 * Unplayed flex = proposed | accepted (flex lifecycle: proposed -> accepted -> confirmed, void terminal).
 * Disputed flex = flex_match_results.status = 'disputed' on a season match.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const resultText = { value: "" };

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin"],
  requireStaff: async () => ({ ok: true }),
  guardStaffError: () => ({ content: [{ type: "text", text: "denied" }], isError: true }),
}));

/** Minimal PostgREST-shaped builder: select / eq / in / maybeSingle, awaitable. */
function builder(table: string) {
  let rows: Row[] = [...(tables[table] ?? [])];
  const api: any = {
    select: () => api,
    eq: (col: string, val: unknown) => {
      rows = rows.filter((r) => r[col] === val);
      return api;
    },
    in: (col: string, vals: unknown[]) => {
      rows = rows.filter((r) => vals.includes(r[col]));
      return api;
    },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
  };
  return api;
}

vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({ from: (table: string) => builder(table) }),
}));

async function run(seasonId: string): Promise<{ isReady: boolean; text: string }> {
  const mod = await import("@/lib/mcp/tools/admin-season-close-readiness");
  const tool: any = (mod as any).default;
  const out = await tool.handler({ season_id: seasonId }, {} as any);
  resultText.value = out.content[0].text;
  return { isReady: out.structuredContent.is_ready, text: resultText.value };
}

const SEASON = "11111111-1111-4111-8111-111111111111";
const seasonRow = { id: SEASON, league_id: "l", name: "Flex S1", status: "open", ends_at: null, leagues: { name: "KL Tennis", sport: "tennis" } };

beforeEach(() => {
  tables.league_seasons = [seasonRow];
  tables.league_fixtures = [];
  tables.flex_matches = [];
  tables.flex_match_results = [];
});

describe("season close readiness sees flex matches (D6)", () => {
  it("BLOCKS when a flex match is still proposed (unplayed)", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "proposed" }];
    const r = await run(SEASON);
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/1 flex match(es)? remain(s)? unplayed/i);
  });

  it("BLOCKS when a flex match is accepted but not yet played", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "accepted" }];
    expect((await run(SEASON)).isReady).toBe(false);
  });

  it("BLOCKS when a flex result is disputed", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "confirmed" }];
    tables.flex_match_results = [{ match_id: "m1", status: "disputed" }];
    const r = await run(SEASON);
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/dispute/i);
  });

  it("negative control: confirmed and void flex matches with no dispute are READY", async () => {
    tables.flex_matches = [
      { id: "m1", season_id: SEASON, status: "confirmed" },
      { id: "m2", season_id: SEASON, status: "void" },
    ];
    tables.flex_match_results = [{ match_id: "m1", status: "confirmed" }];
    expect((await run(SEASON)).isReady).toBe(true);
  });

  // Phase C: the MCP copy follows season-close-readiness.functions.ts — anything not confirmed/void
  // is unplayed, and a pending_confirm result keeps its match unplayed (counted once).
  it("BLOCKS when a flex match is reported or attended but not confirmed", async () => {
    tables.flex_matches = [
      { id: "m1", season_id: SEASON, status: "reported" },
      { id: "m2", season_id: SEASON, status: "attended" },
    ];
    const r = await run(SEASON);
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/2 flex matches remain unplayed/);
  });

  it("BLOCKS on a pending_confirm result and counts its match once", async () => {
    tables.flex_matches = [
      { id: "m1", season_id: SEASON, status: "reported" },
      { id: "m2", season_id: SEASON, status: "confirmed" },
    ];
    tables.flex_match_results = [
      { match_id: "m1", status: "pending_confirm" },
      { match_id: "m2", status: "pending_confirm" },
    ];
    const r = await run(SEASON);
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/2 flex matches remain unplayed/);
  });

  it("team league behaviour is unchanged: a scheduled league fixture still blocks", async () => {
    tables.league_fixtures = [{ id: "f1", season_id: SEASON, status: "scheduled", sheet_status: "draft" }];
    const r = await run(SEASON);
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/fixtures remain unplayed/);
  });
});
