import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const state = {
    roles: { admin: true, super_admin: false } as Record<string, unknown>,
    failures: new Set<string>(),
    caps: {} as Record<string, number>,
    rows: {} as Record<string, Array<Record<string, unknown>>>,
    reads: [] as Array<{ source: string; count: unknown; order: string; from: number; to: number }>,
  };
  const builder = (source: string) => {
    let count: unknown = null;
    let order = "";
    const query = {
      select(_columns: string, options?: { count: string }) { count = options?.count; return query; },
      gte() { return query; },
      order(column: string) { order = column; return query; },
      range(from: number, to: number) {
        state.reads.push({ source, count, order, from, to });
        const rows = state.rows[source] ?? [];
        if (state.failures.has(source)) {
          return Promise.resolve({ data: null, error: { message: "source failed" }, count: null });
        }
        // Emulate a PostgREST row ceiling smaller than the requested page.
        return Promise.resolve({ data: rows.slice(from, from + 1), error: null, count: state.caps[source] ?? rows.length });
      },
    };
    return query;
  };
  return { state, builder };
});
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain,
      handler: (handler: unknown) => handler };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (source: string) => fixture.builder(source) },
}));
import { getAdminUsersGeo } from "@/lib/admin-users-geo.functions";

const staffClient = {
  rpc(name: string, input?: { _role?: string }, options?: { count: string }) {
    if (name === "has_role") return Promise.resolve({
      data: fixture.state.roles[input?._role ?? ""], error: null,
    });
    return fixture.builder("profile_integrity").select("profile_id", options);
  },
};
const load = (includeInternalTest = false, privacyLevel = "operations") =>
  (getAdminUsersGeo as unknown as (args: unknown) => Promise<any>)({
    context: { userId: "staff", supabase: staffClient },
    data: { includeInternalTest, privacyLevel },
  });

beforeEach(() => {
  fixture.state.roles = { admin: true, super_admin: false };
  fixture.state.failures.clear();
  fixture.state.caps = {};
  fixture.state.reads.length = 0;
  fixture.state.rows = {
    profiles: [
      { id: "real-a", city: "Kuala Lumpur", created_at: "2026-10-31T16:00:00.000Z" },
      { id: "orphan-b", city: "Kuala Lumpur", created_at: "2026-10-01T00:00:00.000Z" },
      { id: "test-c", city: "Kuala Lumpur", created_at: "2026-10-02T00:00:00.000Z" },
    ],
    sports: [{ id: "s1", name: "Futsal" }, { id: "s2", name: "Padel" }],
    user_sport_prefs: [
      { user_id: "real-a", favorite_sport_ids: ["s1"] },
      { user_id: "orphan-b", favorite_sport_ids: ["s2"] },
      { user_id: "test-c", favorite_sport_ids: ["s2"] },
    ],
    user_presence: [],
    account_classifications: [
      { user_id: "real-a", account_kind: "real" },
      { user_id: "orphan-b", account_kind: "real" },
      { user_id: "test-c", account_kind: "test" },
    ],
    profiles_private: [],
    profile_integrity: [{ profile_id: "orphan-b" }],
  };
});

describe("complete and correctly scoped user analytics", () => {
  it("continues across smaller PostgREST pages and proves each exact input", async () => {
    const result = await load();
    expect(result.sourceCompleteness).toBe("complete");
    expect(fixture.state.reads.filter((r) => r.source === "profiles").map((r) => r.from)).toEqual([0, 1, 2]);
    expect(fixture.state.reads.every((r) => r.count === "exact" && Boolean(r.order))).toBe(true);
  });

  it("derives real user totals and top sports from the same orphan-filtered cohort", async () => {
    const result = await load();
    expect(result.totals).toMatchObject({
      users: 1, excludedOrphans: 1, excludedByClassification: 2, orphanScope: "excluded", scope: "real_only",
    });
    expect(result.topSports).toEqual([{ name: "Futsal", count: 1 }]);
    expect(result.cities).toEqual([]);
  });

  it("includes test accounts only in requested staff metrics and never orphan profiles or privacy pins", async () => {
    const result = await load(true);
    expect(result.totals.users).toBe(2);
    expect(result.topSports).toEqual([{ name: "Futsal", count: 1 }, { name: "Padel", count: 1 }]);
    expect(result.cities).toEqual([]);
    const showcase = await load(true, "showcase");
    expect(showcase.totals.users).toBe(1);
    expect(showcase.topSports).toEqual([{ name: "Futsal", count: 1 }]);
  });

  it("groups signup months using the Malaysia calendar boundary", async () => {
    const result = await load();
    expect(result.growth).toEqual([{ month: "2026-11", count: 1 }]);
    expect(result.reportingTimezone).toBe("Asia/Kuala_Lumpur");
  });

  it.each(["profiles", "sports", "user_sport_prefs", "user_presence", "account_classifications",
    "profiles_private", "profile_integrity"])("refuses failed %s input instead of reporting zero", async (source) => {
    fixture.state.failures.add(source);
    await expect(load()).rejects.toThrow("User analytics source unavailable");
  });

  it("refuses the explicit row ceiling instead of returning a successful truncated population", async () => {
    fixture.state.caps.profiles = 50_001;
    await expect(load()).rejects.toThrow("User analytics source unavailable: profiles");
  });

  it.each(["true", 1, {}, ["admin"]])("rejects truthy malformed role evidence %j", async (data) => {
    fixture.state.roles.admin = data;
    await expect(load()).rejects.toThrow("Forbidden");
    expect(fixture.state.reads).toEqual([]);
  });

  it("accepts explicit super-admin authority through the existing role set", async () => {
    fixture.state.roles = { admin: false, super_admin: true };
    expect((await load()).totals.users).toBe(1);
  });

  it("keeps an exact empty population as zero when all sources successfully complete", async () => {
    for (const key of Object.keys(fixture.state.rows)) fixture.state.rows[key] = [];
    const result = await load();
    expect(result.totals.users).toBe(0);
    expect(result.growth).toEqual([]);
    expect(result.topSports).toEqual([]);
  });
});
