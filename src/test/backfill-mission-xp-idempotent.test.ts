/**
 * backfillMissionXp must be idempotent: running it twice in a row against the
 * same plan_item_completions data may NOT create duplicate weekly_mission or
 * weekly_milestone xp_events.
 *
 * We mock supabaseAdmin with an in-memory table store so the handler runs
 * its real logic against a deterministic fixture.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

// ----- in-memory fixture -----
type Row = Record<string, any>;
const tables: Record<string, Row[]> = {
  user_roles: [{ user_id: "admin-1", role: "admin" }],
  plan_item_completions: [
    { user_id: "u1", week_start: "2026-05-25", category: "sport", title: "Run 5k" },
    { user_id: "u1", week_start: "2026-05-25", category: "sport", title: "Stretch" },
    { user_id: "u1", week_start: "2026-05-25", category: "sport", title: "Sprints" },
    { user_id: "u1", week_start: "2026-05-25", category: "deen", title: "Fajr" },
    { user_id: "u1", week_start: "2026-05-25", category: "deen", title: "Dhuhr" },
    { user_id: "u1", week_start: "2026-05-25", category: "deen", title: "Asr" },
    // 6 completions => milestone week
    { user_id: "u2", week_start: "2026-05-25", category: "sport", title: "Walk" },
  ],
  xp_events: [],
  weekly_milestone_unlocks: [],
};

function applyEqFilters(rows: Row[], filters: Array<[string, any]>) {
  return rows.filter((r) => filters.every(([k, v]) => r[k] === v));
}
function applyNeqFilters(rows: Row[], filters: Array<[string, any]>) {
  return rows.filter((r) => filters.every(([k, v]) => r[k] !== v));
}

function makeQuery(table: string) {
  const eqs: Array<[string, any]> = [];
  const neqs: Array<[string, any]> = [];
  const q: any = {
    select() {
      return q;
    },
    eq(k: string, v: any) {
      eqs.push([k, v]);
      return q;
    },
    neq(k: string, v: any) {
      neqs.push([k, v]);
      return q;
    },
    order() {
      return q;
    },
    limit() {
      return q;
    },
    maybeSingle() {
      const rows = applyNeqFilters(applyEqFilters(tables[table] ?? [], eqs), neqs);
      return Promise.resolve({ data: rows[0] ?? null, error: null });
    },
    then(resolve: any) {
      const rows = applyNeqFilters(applyEqFilters(tables[table] ?? [], eqs), neqs);
      return Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve);
    },
    insert(rows: Row | Row[], opts?: any) {
      const arr = Array.isArray(rows) ? rows : [rows];
      (tables[table] ??= []).push(...arr);
      return Promise.resolve({ data: arr, error: null, count: arr.length });
    },
    upsert(rows: Row[], opts?: any) {
      const conflict: string[] = (opts?.onConflict ?? "")
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean);
      const existing = (tables[table] ??= []);
      const inserted: Row[] = [];
      for (const r of rows) {
        const dup = existing.some((e) => conflict.every((k) => e[k] === r[k]));
        if (!dup) {
          existing.push(r);
          inserted.push(r);
        }
      }
      return Promise.resolve({ data: inserted, error: null, count: inserted.length });
    },
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => makeQuery(table),
    auth: { admin: { listUsers: async () => ({ data: { users: [] }, error: null }) } },
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

vi.mock("@tanstack/react-start", () => {
  const createServerFn = () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: (validator: any) => {
        chain._validator = validator;
        return chain;
      },
      handler:
        (fn: any) =>
        (args: any = {}) =>
          fn({
            data: chain._validator ? chain._validator(args.data ?? {}) : args.data,
            context: args.context ?? { userId: "admin-1" },
          }),
    };
    return chain;
  };
  return { createServerFn };
});

beforeEach(() => {
  tables.xp_events = [];
  tables.weekly_milestone_unlocks = [];
});

describe("backfillMissionXp idempotency", () => {
  it("never creates duplicate xp_events on repeated runs", async () => {
    const mod = await import("@/lib/admin/xp-audit.functions");
    const run = () => (mod.backfillMissionXp as any)({ data: {}, context: { userId: "admin-1" } });

    const first = await run();
    expect(first.ok).toBe(true);
    expect(first.insertedMissions).toBe(7);
    expect(first.insertedMilestoneXp).toBe(1); // u1 hits 6 completions
    expect(first.insertedMilestoneUnlocks).toBe(1);

    const afterFirstMissions = tables.xp_events.filter((e) => e.reason === "weekly_mission").length;
    const afterFirstMilestones = tables.xp_events.filter(
      (e) => e.reason === "weekly_milestone",
    ).length;
    expect(afterFirstMissions).toBe(7);
    expect(afterFirstMilestones).toBe(1);

    const second = await run();
    expect(second.ok).toBe(true);
    expect(second.insertedMissions).toBe(0);
    expect(second.insertedMilestoneXp).toBe(0);
    expect(second.insertedMilestoneUnlocks).toBe(0);

    // Row counts must be unchanged.
    expect(tables.xp_events.filter((e) => e.reason === "weekly_mission").length).toBe(
      afterFirstMissions,
    );
    expect(tables.xp_events.filter((e) => e.reason === "weekly_milestone").length).toBe(
      afterFirstMilestones,
    );
    expect(tables.weekly_milestone_unlocks.length).toBe(1);

    // Third run for good measure — still no duplicates.
    const third = await run();
    expect(third.insertedMissions).toBe(0);
    expect(third.insertedMilestoneXp).toBe(0);
    expect(tables.xp_events.length).toBe(8);
  });

  it("dry-run never writes", async () => {
    const mod = await import("@/lib/admin/xp-audit.functions");
    const r = await (mod.backfillMissionXp as any)({
      data: { dryRun: true },
      context: { userId: "admin-1" },
    });
    expect(r.dryRun).toBe(true);
    expect(r.missionsToInsert).toBe(7);
    expect(tables.xp_events.length).toBe(0);
    expect(tables.weekly_milestone_unlocks.length).toBe(0);
  });
});
