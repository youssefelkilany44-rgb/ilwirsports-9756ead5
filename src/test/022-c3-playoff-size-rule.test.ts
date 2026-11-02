/**
 * C3-E (2026-10-25) — the playoff size follows the season's qualifier rule (qualifier_rules.top_n,
 * default 8). Nothing in the close paths hard-codes a size and no caller can override it.
 *
 * Behaviour: clampPlayoffTopN and readSeasonPlayoffTopN, with a fake client that returns the
 * stored row, a missing row (default 8) and a read error (must throw, never default).
 * Source pins: each close path reads the rule through the shared reader, and the old hard-coded
 * sizes are gone. Negative control, by grep on `git show HEAD:<file>`: every substring the
 * `not.toContain` pins forbid is present in the old files (for example top_n_per_division x7 in the
 * flex MCP tool, AUTO_CLOSE_TOP_N x2, PLAYOFF_TOP_N x1, slice(0, 8) x1), so the pins fail on HEAD.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PLAYOFF_TOP_N_DEFAULT,
  clampPlayoffTopN,
  readSeasonPlayoffTopN,
} from "@/lib/leagues/playoff-size";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

type Reply = { data: unknown; error: unknown };

/** A stand-in for supabase.from("qualifier_rules").select().eq().maybeSingle(). */
function fakeRulesClient(reply: Reply) {
  const seen: Array<{ table: string; column?: string; value?: unknown }> = [];
  let table = "";
  const chain = {
    select: (_cols: string) => chain,
    eq: (column: string, value: unknown) => {
      seen.push({ table, column, value });
      return chain;
    },
    maybeSingle: async () => reply,
  };
  const client = {
    from: (name: string) => {
      table = name;
      seen.push({ table: name });
      return chain;
    },
  };
  return { client, seen };
}

describe("clampPlayoffTopN: the stored rule is clamped to the engine range", () => {
  it("uses the documented default (8) for a missing, empty or non-numeric value", () => {
    expect(PLAYOFF_TOP_N_DEFAULT).toBe(8);
    expect(clampPlayoffTopN(undefined)).toBe(8);
    expect(clampPlayoffTopN(null)).toBe(8);
    expect(clampPlayoffTopN("")).toBe(8);
    expect(clampPlayoffTopN("abc")).toBe(8);
    expect(clampPlayoffTopN(Number.NaN)).toBe(8);
  });

  it("keeps a stored size and truncates a fraction", () => {
    expect(clampPlayoffTopN(4)).toBe(4);
    expect(clampPlayoffTopN(16)).toBe(16);
    expect(clampPlayoffTopN("6")).toBe(6);
    expect(clampPlayoffTopN(7.9)).toBe(7);
  });

  it("clamps to 2..64 (the engine needs two teams for a playoff)", () => {
    expect(clampPlayoffTopN(1)).toBe(2);
    expect(clampPlayoffTopN(0)).toBe(2);
    expect(clampPlayoffTopN(-5)).toBe(2);
    expect(clampPlayoffTopN(99)).toBe(64);
  });
});

describe("readSeasonPlayoffTopN: the one reader every close path uses", () => {
  it("reads qualifier_rules for this season and returns the stored size", async () => {
    const { client, seen } = fakeRulesClient({ data: { top_n: 4 }, error: null });
    await expect(readSeasonPlayoffTopN(client, "season-a")).resolves.toBe(4);
    expect(seen).toContainEqual({ table: "qualifier_rules" });
    expect(seen).toContainEqual({ table: "qualifier_rules", column: "season_id", value: "season-a" });
  });

  it("returns the default 8 when the season has no rule row (the schema default)", async () => {
    const { client } = fakeRulesClient({ data: null, error: null });
    await expect(readSeasonPlayoffTopN(client, "season-b")).resolves.toBe(8);
  });

  it("throws on a read error instead of falling back to 8 (a wrong bracket is worse than a refused close)", async () => {
    const { client } = fakeRulesClient({ data: null, error: { message: "permission denied" } });
    await expect(readSeasonPlayoffTopN(client, "season-c")).rejects.toThrow(
      "Could not read the season's playoff size",
    );
  });
});

describe("source pins: active playoff close reads size from the rule; paused team close stays isolated", () => {
  it("team close remains isolated and does not advertise a seed size as executable", () => {
    const src = read("src/lib/leagues.functions.ts");
    const start = src.indexOf("export async function runLeagueSeasonClose");
    const end = src.indexOf("/* --- getMyLeagueRegistration", start);
    const engine = src.slice(start, end);
    const pauseAt = engine.indexOf("throwTeamClosePaused();");
    expect(pauseAt).toBeGreaterThan(-1);
    expect(engine).toContain("readSeasonPlayoffTopN(supabase, data.season_id)");
    expect(engine).toContain(".slice(0, topN);");
    expect(engine.indexOf(".insert(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(engine.indexOf(".update(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(src).not.toContain("top_n: z.number().int().min(2).max(64).default(8)");
  });
  it("the flex engine reads the rule before the override audit and takes no caller size", () => {
    const src = read("src/lib/flex-leagues.functions.ts");
    const engine = src.slice(src.indexOf("export async function runFlexSeasonClose"));
    const readAt = engine.indexOf("readSeasonPlayoffTopN(supabase, data.season_id)");
    const auditAt = engine.indexOf("writeSeasonCloseOverrideAudit({");
    expect(readAt).toBeGreaterThan(0);
    expect(auditAt).toBeGreaterThan(readAt);
    expect(engine).toContain("ordered.slice(0, topN)");
    expect(src).not.toContain("top_n_per_division");
  });

  it("the auto-close scheduler passes no size and the hard-coded constant is gone", () => {
    const src = read("src/lib/leagues/season-auto-close.server.ts");
    expect(src).not.toContain("AUTO_CLOSE_TOP_N");
    expect(src).not.toMatch(/top_n:/);
  });

  it("the MCP team and flex close tools bind the rule-derived size and expose no size input", () => {
    const team = read("src/lib/mcp/tools/admin-close-season.ts");
    expect(team).not.toContain("PLAYOFF_TOP_N = 8");
    expect(team).not.toContain("top_n: PLAYOFF_TOP_N");
    expect(team).toContain("readSeasonPlayoffTopN(sb, input.season_id)");
    expect(team).toMatch(/previewState = \{[\s\S]*playoff_top_n: playoffTopN/);

    const flex = read("src/lib/mcp/tools/staff-close-flex-season.ts");
    expect(flex).not.toContain("top_n_per_division");
    expect(flex).not.toContain("?? 2;");
    expect(flex).toContain("readSeasonPlayoffTopN(sb, input.season_id)");
    expect(flex).toMatch(/previewState = \{[\s\S]*playoff_top_n: playoffTopN/);
    expect(flex).toContain('table: "league_seasons"');
  });

  it("the shared close helper sends no size and the console shows the rule instead of an editable 8", () => {
    const helper = read("src/lib/season-close-readiness.functions.ts");
    expect(helper).not.toContain("top_n");
    expect(helper).not.toContain("topN = 8");

    const console = read("src/routes/leagues.$leagueId.console.tsx");
    expect(console).not.toContain("setPlayoffTopN");
    expect(console).not.toContain("const [playoffTopN, setPlayoffTopN]");
    expect(console).toContain("readSeasonPlayoffTopN(supabase, activeSeason!.id)");
  });

  it("the public bracket reads the rule through the definer RPC and derives its rounds from the size", () => {
    const bracket = read("src/components/leagues/flex/FlexPlayoffs.tsx");
    expect(bracket).toContain('rpc("season_playoff_top_n"');
    expect(bracket).not.toContain(".slice(0, 8)");
    expect(bracket).not.toContain('["Quarter-finals", "Semi-finals", "Final"]');
    expect(bracket).toContain("bracketSeedOrder(nextPowerOfTwo(size))");
  });
});
