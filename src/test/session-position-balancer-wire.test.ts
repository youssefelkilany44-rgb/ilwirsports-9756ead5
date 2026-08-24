import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static guards for the position-balancer wiring in the sessions app layer.
 *
 * Pins the migration (position column + CHECK + index), the position-capture
 * server fn, and autoBalanceSessionTeams (host gate, active-only query,
 * rating resolution with 1500 default, UI-ready response shape).
 */

function src(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}
function sqlFile(file: string): string {
  return readFileSync(resolve(process.cwd(), "supabase/migrations", file), "utf8");
}

const SESSIONS_FN = "src/lib/sessions.functions.ts";
const BALANCER = "src/lib/position-balance.ts";
const MIGRATION = "20260824161000_session_participant_positions.sql";

describe("migration — session_participants.position", () => {
  const sql = sqlFile(MIGRATION);

  it("adds a nullable position text column (NULL = no preference)", () => {
    expect(sql).toMatch(
      /ADD COLUMN IF NOT EXISTS position text/,
    );
  });

  it("CHECK constrains positions to GK/DEF/MID/FWD", () => {
    expect(sql).toMatch(
      /CHECK \(position IN \('GK', 'DEF', 'MID', 'FWD'\)\)/,
    );
  });

  it("old constraint dropped before re-adding (idempotent re-run)", () => {
    expect(sql).toMatch(/DROP CONSTRAINT IF EXISTS session_participants_position_check/);
  });

  it("indexes session_id + position for the balancer's hot query", () => {
    expect(sql).toMatch(
      /CREATE INDEX IF NOT EXISTS idx_session_participants_position\s*\n?\s*ON public\.session_participants\(session_id, position\)/,
    );
  });
});

describe("server fns — position capture", () => {
  const src_ = src(SESSIONS_FN);

  it("setMySessionPosition validates against the exact 4-position enum, nullable", () => {
    const body = src_.slice(
      src_.indexOf("export const setMySessionPosition"),
      src_.indexOf("export const autoBalanceSessionTeams"),
    );
    expect(body).toContain('z.enum(PICKUP_POSITIONS).nullable()');
    // Scoped to ONE session + caller's own row.
    expect(body).toContain('.eq("session_id", data.sessionId)');
    expect(body).toContain('.eq("user_id", userId)');
  });
});

describe("server fn — autoBalanceSessionTeams contract", () => {
  const body = (() => {
    const s = src(SESSIONS_FN);
    return s.slice(s.indexOf("export const autoBalanceSessionTeams"), s.indexOf("// C-2: leaveSession"));
  })();

  it("exists and delegates to the pure balancer", () => {
    expect(body).toContain("export const autoBalanceSessionTeams");
    expect(body).toContain('@/lib/position-balance');
    expect(body).toContain("balanceTeamsByPosition(players)");
  });

  it("is HOST-gated (team sheets are host authority)", () => {
    expect(body).toContain("Only the host can auto-balance teams");
  });

  it("balances ACTIVE players only (joined/attended — never waitlist/left)", () => {
    expect(body).toContain('.in("status", ["joined", "attended"])');
  });

  it("requires at least 2 active players", () => {
    expect(body).toContain("Need at least 2 active players to balance teams");
  });

  it("resolves Glicko from flex_players; unrated players default to 1500", () => {
    expect(body).toContain('from("flex_players")');
    expect(body).toContain("?? 1500");
  });

  it("returns the directive response shape (teams + avgs + delta)", () => {
    expect(body).toContain("avgRatingA: result.avgA");
    expect(body).toContain("avgRatingB: result.avgB");
    expect(body).toContain("ratingDelta: Math.abs(result.avgA - result.avgB)");
    expect(body).toContain("teamA: result.a");
    expect(body).toContain("teamB: result.b");
  });
});

describe("pure balancer — integration contract unchanged", () => {
  it("still exports the zero-dependency entry point", () => {
    const bal = src(BALANCER);
    expect(bal).toContain("export function balanceTeamsByPosition(");
    expect(bal).not.toMatch(/from ["']@?\/?lib|from ["']@supabase|require\(/);
  });
});
