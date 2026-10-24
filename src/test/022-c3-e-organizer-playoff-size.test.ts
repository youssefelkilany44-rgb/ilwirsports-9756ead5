/**
 * C3-E slice 1 (2026-10-25) — the league organizer sets their own season's playoff size from the
 * console. Behaviour test of the real module: the organizer-or-competition-staff guard, the closed
 * season refusal, the qualifier_rules write and the audit row. The audit writer is stubbed (its
 * failure is simulated), and the Supabase client is an in-memory fake that fails on any table the
 * module should not touch.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SEASON = "11111111-1111-4111-8111-111111111111";
const LEAGUE = "22222222-2222-4222-8222-222222222222";
const ORGANIZER = "aaaaaaaa-0000-4000-8000-000000000001";
const STAFF = "aaaaaaaa-0000-4000-8000-000000000002";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000003";
const REASON = "Eight is too many for a six-team division";

const h = vi.hoisted(() => ({
  season: null as Record<string, unknown> | null,
  league: null as Record<string, unknown> | null,
  rule: null as { season_id: string; top_n: number } | null,
  staffRoles: new Set<string>(),
  roleError: false,
  upserts: [] as Array<{ row: Record<string, unknown>; options: unknown }>,
  audits: [] as Array<{ actor: string; action: string; extra: Record<string, unknown> }>,
  auditThrows: false,
  touched: [] as string[],
}));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({
  logAdminMutation: async (_sb: unknown, actor: string, action: string, opts: { extra: Record<string, unknown> }) => {
    if (h.auditThrows) throw new Error("Admin audit write failed: store unavailable");
    h.audits.push({ actor, action, extra: opts.extra });
  },
}));

/** In-memory client: reads the fixtures above, records every write, refuses unknown tables. */
function fakeClient() {
  const select = (table: string) => {
    if (table === "league_seasons") {
      return { eq: () => ({ maybeSingle: async () => ({ data: h.season, error: null }) }) };
    }
    if (table === "leagues") {
      return { eq: () => ({ maybeSingle: async () => ({ data: h.league, error: null }) }) };
    }
    if (table === "qualifier_rules") {
      return { eq: () => ({ maybeSingle: async () => ({ data: h.rule, error: null }) }) };
    }
    throw new Error(`unexpected table read in organizer playoff-size path: ${table}`);
  };
  return {
    from: (table: string) => {
      h.touched.push(table);
      return {
        select: () => select(table),
        upsert: async (row: Record<string, unknown>, options: unknown) => {
          if (table !== "qualifier_rules") throw new Error(`unexpected write to ${table}`);
          h.upserts.push({ row, options });
          h.rule = { season_id: String(row.season_id), top_n: Number(row.top_n) };
          return { error: null };
        },
      };
    },
    rpc: async (_fn: string, args: { _user_id: string; _role: string }) => {
      if (h.roleError) return { data: null, error: { message: "boom" } };
      return { data: h.staffRoles.has(args._role) && args._user_id === STAFF, error: null };
    },
  };
}

import { SetSeasonPlayoffSizeInput } from "@/lib/leagues/playoff-size";
import { setSeasonPlayoffSizeForActor } from "@/lib/leagues/season-playoff-size.server";

const sb = () => fakeClient() as any;

beforeEach(() => {
  h.season = { id: SEASON, name: "Spring", status: "active", league_id: LEAGUE };
  h.league = { id: LEAGUE, organizer_id: ORGANIZER, organizer_user_id: null };
  h.rule = null;
  h.staffRoles = new Set();
  h.roleError = false;
  h.upserts.length = 0;
  h.audits.length = 0;
  h.auditThrows = false;
  h.touched.length = 0;
});

describe("organizer playoff size: who may change it", () => {
  it("lets the organizer of the league set their own season's playoff size", async () => {
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: ORGANIZER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: true, fromTopN: 8, topN: 4, auditFailed: false });
    expect(h.upserts).toHaveLength(1);
    expect(h.upserts[0].row).toMatchObject({ season_id: SEASON, top_n: 4 });
    expect(h.upserts[0].options).toEqual({ onConflict: "season_id" });
  });

  it("lets the organizer in when ownership lives in organizer_user_id", async () => {
    // League creation writes organizer_user_id, not organizer_id, so a guard
    // that reads only organizer_id refuses the organizer of every league made
    // since that column landed. leagues.functions.ts treats either as owner.
    h.league = { id: LEAGUE, organizer_id: null, organizer_user_id: ORGANIZER };
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: ORGANIZER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: true, topN: 4 });
    expect(h.upserts).toHaveLength(1);
  });

  it("lets competition staff set the size of a season they do not organize", async () => {
    h.staffRoles = new Set(["tournament_manager"]);
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: STAFF,
      seasonId: SEASON,
      topN: 6,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: true, topN: 6 });
    expect(h.audits[0].actor).toBe(STAFF);
  });

  it("refuses any other signed-in user before writing or auditing anything", async () => {
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: OTHER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: false, code: "forbidden" });
    expect(h.upserts).toHaveLength(0);
    expect(h.audits).toHaveLength(0);
  });

  it("fails closed when the role check errors, so a broken check never grants access", async () => {
    h.roleError = true;
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: OTHER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: false, code: "role_check_failed" });
    expect(h.upserts).toHaveLength(0);
  });
});

describe("organizer playoff size: what is refused", () => {
  it("returns not_found for a season that does not exist and writes nothing", async () => {
    h.season = null;
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: ORGANIZER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: false, code: "not_found" });
    expect(h.upserts).toHaveLength(0);
  });

  it("refuses a closed season, because its playoff already exists", async () => {
    h.season = { id: SEASON, name: "Spring", status: "completed", league_id: LEAGUE };
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: ORGANIZER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: false, code: "season_closed" });
    expect(h.upserts).toHaveLength(0);
    expect(h.audits).toHaveLength(0);
  });

  it("keeps the input bounds: the size is 2..64 and the reason is 8 characters or more", () => {
    expect(SetSeasonPlayoffSizeInput.safeParse({ seasonId: SEASON, topN: 1, reason: REASON }).success).toBe(false);
    expect(SetSeasonPlayoffSizeInput.safeParse({ seasonId: SEASON, topN: 65, reason: REASON }).success).toBe(false);
    expect(SetSeasonPlayoffSizeInput.safeParse({ seasonId: SEASON, topN: 2, reason: REASON }).success).toBe(true);
    expect(SetSeasonPlayoffSizeInput.safeParse({ seasonId: SEASON, topN: 64, reason: REASON }).success).toBe(true);
    expect(SetSeasonPlayoffSizeInput.safeParse({ seasonId: SEASON, topN: 4, reason: "short" }).success).toBe(false);
    expect(SetSeasonPlayoffSizeInput.safeParse({ seasonId: "not-a-uuid", topN: 4, reason: REASON }).success).toBe(false);
  });
});

describe("organizer playoff size: the audit", () => {
  it("writes one season_playoff_size.set row with the from size, the to size and the reason", async () => {
    h.rule = { season_id: SEASON, top_n: 6 };
    await setSeasonPlayoffSizeForActor(sb(), { actorId: ORGANIZER, seasonId: SEASON, topN: 4, reason: REASON });
    expect(h.audits).toHaveLength(1);
    expect(h.audits[0].action).toBe("season_playoff_size.set");
    expect(h.audits[0].extra).toMatchObject({ season_id: SEASON, from_top_n: 6, to_top_n: 4, reason: REASON });
  });

  it("surfaces an audit failure after the save as audit_failed with a trace id, never as a silent success", async () => {
    h.auditThrows = true;
    const out = await setSeasonPlayoffSizeForActor(sb(), {
      actorId: ORGANIZER,
      seasonId: SEASON,
      topN: 4,
      reason: REASON,
    });
    expect(out).toMatchObject({ ok: true, auditFailed: true });
    expect((out as { traceId: string }).traceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(h.upserts).toHaveLength(1);
  });

  it("never touches a table outside the season, the league and the qualifier rule", async () => {
    await setSeasonPlayoffSizeForActor(sb(), { actorId: ORGANIZER, seasonId: SEASON, topN: 4, reason: REASON });
    expect([...new Set(h.touched)].sort()).toEqual(["league_seasons", "leagues", "qualifier_rules"]);
  });
});

// ---------------------------------------------------------------------------
// The console wiring. The route is ~900 lines and needs a router, so this is a
// source pin rather than a render: the behaviour is proven above against the
// real module, and what needs proving here is that the organizer screen actually
// reaches that module and hides the control where the server would refuse.
// ---------------------------------------------------------------------------
describe("organizer console wiring", () => {
  const src = readFileSync(
    resolve(__dirname, "../routes/leagues.$leagueId.console.tsx"),
    "utf8",
  );

  it("saves through the shared module, not a second write path", () => {
    expect(src).toContain("setSeasonPlayoffSize");
    expect(src).toContain('from "@/lib/leagues/season-playoff-size.functions"');
    // A direct qualifier_rules write from the console would bypass the guard.
    expect(src).not.toMatch(/from\("qualifier_rules"\)\s*\.\s*upsert/);
  });

  it("hides the control on a closed season, where the server refuses anyway", () => {
    expect(src).toMatch(/activeSeason\.status !== "completed"/);
  });

  it("collects a size and a reason, and shows a refusal as a sentence", () => {
    expect(src).toContain("aria-label=\"Teams in the playoff\"");
    expect(src).toContain("aria-label=\"Reason for the change\"");
    expect(src).toMatch(/role="alert"/);
  });

  it("keeps every control at a 44px touch target", () => {
    const section = src.slice(src.indexOf("Change playoff size") - 2500, src.indexOf("Close season → playoffs"));
    const targets = section.match(/min-h-11/g) ?? [];
    expect(targets.length).toBeGreaterThanOrEqual(4);
  });

  it("reports an audit failure instead of a clean success", () => {
    expect(src).toContain("res.auditFailed");
    expect(src).toContain("traceId");
  });
});
