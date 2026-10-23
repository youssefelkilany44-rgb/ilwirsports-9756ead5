/**
 * 022 / Phase C / W4 — the admin signups and sessions lists.
 *
 *  - Role: the lists read member PII and session rosters. They admit admin, super_admin and moderator only.
 *    A store or tournament role alone is refused.
 *  - Search: the term reaches PostgREST `.or(...)` and LIKE. The filter characters , ( ) * % are neutralised
 *    before it, so one search cannot add a clause to the filter.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  roles: [] as string[],
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

function builder(table: string) {
  const api: any = {
    select: (...args: unknown[]) => {
      state.calls.push({ table, method: "select", args });
      return api;
    },
    or: (...args: unknown[]) => {
      state.calls.push({ table, method: "or", args });
      return api;
    },
    ilike: (...args: unknown[]) => {
      state.calls.push({ table, method: "ilike", args });
      return api;
    },
    eq: (...args: unknown[]) => {
      state.calls.push({ table, method: "eq", args });
      return api;
    },
    gte: () => api,
    lte: () => api,
    not: () => api,
    in: () => api,
    order: () => api,
    limit: () => api,
    range: () => api,
    maybeSingle: async () => ({ data: null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null, count: 0 }),
  };
  return api;
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: (validator: (d: unknown) => unknown) => {
        chain.validator = validator;
        return chain;
      },
      handler:
        (handler: (args: { data: unknown; context: unknown }) => unknown) =>
        async (options: { data?: unknown; context?: unknown } = {}) =>
          handler({
            data: chain.validator ? chain.validator(options.data ?? {}) : options.data,
            context: options.context ?? {},
          }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => builder(table) },
}));

const staffContext = () => ({
  supabase: {
    rpc: async (_name: string, args: { _role: string }) => ({
      data: state.roles.includes(args._role),
      error: null,
    }),
  },
  userId: "staff-1",
});

beforeEach(() => {
  state.roles = [];
  state.calls = [];
});

describe("role gate — admin, super_admin and moderator only", () => {
  it.each(["admin", "super_admin", "moderator"])("%s may read the signups list", async (role) => {
    state.roles = [role];
    const { listRecentSignups } = await import("@/lib/admin-signups.functions");
    const out = await (listRecentSignups as unknown as (o: unknown) => Promise<any>)({
      data: {},
      context: staffContext(),
    });
    expect(out.rows).toEqual([]);
  });

  it.each(["store_manager", "tournament_manager"])(
    "%s alone is refused the signups list",
    async (role) => {
      state.roles = [role];
      const { listRecentSignups } = await import("@/lib/admin-signups.functions");
      await expect(
        (listRecentSignups as unknown as (o: unknown) => Promise<unknown>)({
          data: {},
          context: staffContext(),
        }),
      ).rejects.toThrow("Admin access required");
      // Negative control: the profiles read never happens for a refused caller.
      expect(state.calls.filter((c) => c.table === "profiles")).toHaveLength(0);
    },
  );

  it.each(["store_manager", "tournament_manager"])(
    "%s alone is refused the sessions list and roster",
    async (role) => {
      state.roles = [role];
      const { listStaffSessions, getStaffSessionRoster } =
        await import("@/lib/admin-sessions-list.functions");
      await expect(
        (listStaffSessions as unknown as (o: unknown) => Promise<unknown>)({
          data: {},
          context: staffContext(),
        }),
      ).rejects.toThrow("Admin access required");
      await expect(
        (getStaffSessionRoster as unknown as (o: unknown) => Promise<unknown>)({
          data: { sessionId: "88888888-8888-4888-8888-888888888888" },
          context: staffContext(),
        }),
      ).rejects.toThrow("Admin access required");
      expect(state.calls.filter((c) => c.table === "sessions")).toHaveLength(0);
    },
  );

  it("moderator may read the sessions list", async () => {
    state.roles = ["moderator"];
    const { listStaffSessions } = await import("@/lib/admin-sessions-list.functions");
    const out = await (listStaffSessions as unknown as (o: unknown) => Promise<any>)({
      data: {},
      context: staffContext(),
    });
    expect(out.rows).toEqual([]);
  });
});

describe("search terms cannot inject PostgREST filter clauses", () => {
  it("signups: a crafted term adds no third OR condition and no wildcard", async () => {
    const { applySignupFilters } = await import("@/lib/admin-signups.functions");
    state.calls = [];
    applySignupFilters(builder("profiles") as any, { search: "x,id.eq.1*(a)%" });

    const orCall = state.calls.find((c) => c.method === "or");
    expect(orCall).toBeTruthy();
    const filter = String(orCall!.args[0]);
    // Exactly two conditions: display_name and username. Nothing else.
    expect(filter.split(",")).toHaveLength(2);
    // The raw * and parentheses never reach the value; the % is escaped to a literal.
    expect(filter).not.toMatch(/\*/);
    expect(filter).not.toMatch(/[()]/);
    expect(filter).toContain("\\%");
    // Negative control: before the fix the raw term was interpolated and split into an extra clause.
  });

  it("sessions: the title search neutralises * and escapes % and _", async () => {
    const { applySessionFilters } = await import("@/lib/admin-sessions-list.functions");
    state.calls = [];
    applySessionFilters(builder("sessions") as any, { search: "100%_*" });

    const ilikeCall = state.calls.find((c) => c.method === "ilike");
    expect(ilikeCall).toBeTruthy();
    const pattern = String(ilikeCall!.args[1]);
    expect(pattern).not.toMatch(/\*/);
    expect(pattern).toContain("\\%");
    expect(pattern).toContain("\\_");
  });

  it("a blank search is still no filter at all", async () => {
    const { applySignupFilters } = await import("@/lib/admin-signups.functions");
    state.calls = [];
    applySignupFilters(builder("profiles") as any, { search: "   " });
    expect(state.calls.find((c) => c.method === "or")).toBeUndefined();
  });
});
