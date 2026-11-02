// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  visible: true,
  sessionError: false,
  scorekeeper: true,
  controlError: false,
  captain: true,
  hostTier: "elite" as "free" | "plus" | "pro" | "elite",
  tierFailure: false,
  userId: "22222222-2222-4222-8222-222222222222",
  events: [] as string[],
  writes: [] as string[],
  inserts: [] as Array<{ table: string; value: Record<string, unknown> }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: (fn: (...args: any[]) => unknown) => fn,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: async (client: { kind: string }, id: string) => {
    h.events.push(`tier:${client.kind}:${id}`);
    if (client.kind === "user" && id !== h.userId) return { ok: false, reason: "NOT_MEMBERSHIP_OWNER" };
    if (h.tierFailure && id === host) return { ok: false, reason: "unavailable" };
    return { ok: true, tier: id === host ? h.hostTier : "free" };
  },
}));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  kind: "admin",
  from: (table: string) => query(table, true),
} }));

const host = "11111111-1111-4111-8111-111111111111";
const caller = "22222222-2222-4222-8222-222222222222";
const session = "33333333-3333-4333-8333-333333333333";
const fixture = "44444444-4444-4444-8444-444444444444";
const request = "55555555-5555-4555-8555-555555555555";

function query(table: string, admin = false) {
  let selected = "";
  let wrote = false;
  const filters: Record<string, unknown> = {};
  const finish = async () => {
    if (wrote) return { data: [{ id: request }], error: null };
    if (table === "sessions") {
      h.events.push("session:user");
      if (!h.visible || filters.id !== session || h.sessionError) {
        return { data: null, error: h.sessionError ? { message: "unavailable" } : null };
      }
      return { data: { id: session, host_id: host, title: "Fixture", status: "live", sport_id: null,
        sport: null, is_golden: false, start_at: null, end_at: null, sports: null }, error: null };
    }
    if (table === "session_scorekeepers") {
      if (selected === "user_id") return { data: h.scorekeeper ? { user_id: caller } : null, error: null };
      return { data: h.scorekeeper ? [{ user_id: caller }] : [], error: null };
    }
    if (table === "session_participants") return { data: { user_id: caller }, error: null };
    if (table === "session_team_switch_requests") return { data: {
      id: request, session_id: session, fixture_id: fixture, requester_user_id: host,
      from_team_id: host, to_team_id: caller, status: "pending",
    }, error: null };
    if (table === "session_teams" && selected === "captain_user_id") {
      return { data: { captain_user_id: h.captain ? caller : host }, error: null };
    }
    if (table === "profiles") return { data: admin ? null : { display_name: "Player" }, error: null };
    if (table === "session_match_state") {
      return { data: selected.includes("game_number") ? {
        game_number: 1, left_team_id: null, right_team_id: null, left_score: 0, right_score: 0,
      } : { session_id: session }, error: null };
    }
    return { data: [], error: null };
  };
  const q: any = {
    select: (s: string) => { selected = s; return q; },
    eq: (k: string, v: unknown) => { filters[k] = v; return q; },
    in: () => q, order: () => q, limit: () => q,
    insert: (value: Record<string, unknown>) => { wrote = true; h.writes.push(table); h.inserts.push({ table, value }); return q; },
    update: () => { wrote = true; h.writes.push(table); return q; },
    delete: () => { wrote = true; h.writes.push(table); return q; },
    maybeSingle: finish, single: finish,
    then: (resolve: (result: unknown) => unknown, reject: (error: unknown) => unknown) => finish().then(resolve, reject),
  };
  return q;
}

const userClient = {
  kind: "user",
  from: (table: string) => query(table),
  rpc: async (name: string, args: { p_session?: string }) => {
    if (name === "can_control_arena") {
      h.events.push("control:user");
      return { data: args.p_session === session && (h.userId === host || h.scorekeeper), error: h.controlError ? { message: "unavailable" } : null };
    }
    return { data: false, error: null };
  },
};
const call = (handler: unknown, data: Record<string, unknown>, userId = caller) => {
  h.userId = userId;
  return (handler as (input: unknown) => Promise<any>)({ context: { supabase: userClient, userId }, data });
};

beforeEach(() => {
  h.visible = true; h.sessionError = false; h.scorekeeper = true; h.controlError = false; h.captain = true;
  h.hostTier = "elite"; h.tierFailure = false; h.userId = caller; h.events = []; h.writes = []; h.inserts = [];
});

describe("session-bound host perks", () => {
  it("preserves a visible non-host Arena viewer's paid features without returning the raw tier", async () => {
    const { getArenaState } = await import("@/lib/session-arena.functions");
    const result = await call(getArenaState, { session_id: session });
    expect(result).toMatchObject({ hasProArena: true, hostIsElite: true });
    expect(result).not.toHaveProperty("hostTier");
    expect(h.events.slice(0, 2)).toEqual(["session:user", `tier:admin:${host}`]);
  });

  it("binds the privileged lookup to the visible session host, ignoring requested owner IDs", async () => {
    const { getArenaState } = await import("@/lib/session-arena.functions");
    const result = await call(getArenaState, { session_id: session, host_id: request, user_id: request });
    expect(result).not.toHaveProperty("hostTier");
    expect(h.events).toContain(`tier:admin:${host}`);
    expect(h.events).not.toContain(`tier:admin:${request}`);
  });

  it("keeps a free host's non-host viewer locked and uses the caller client for the host", async () => {
    h.hostTier = "free";
    const { getArenaState } = await import("@/lib/session-arena.functions");
    expect(await call(getArenaState, { session_id: session })).toMatchObject({ hasProArena: false, hostIsElite: false });
    h.events = [];
    await call(getArenaState, { session_id: session }, host);
    expect(h.events).toContain(`tier:user:${host}`);
    expect(h.events).not.toContain(`tier:admin:${host}`);
  });

  it.each(["hidden", "read error"])("denies %s sessions before a privileged tier lookup", async (condition) => {
    h.visible = condition !== "hidden";
    h.sessionError = condition === "read error";
    const { getArenaState } = await import("@/lib/session-arena.functions");
    await expect(call(getArenaState, { session_id: session })).rejects.toThrow("SESSION_NOT_FOUND");
    expect(h.events).toEqual(["session:user"]);
  });

  it("stops a scorekeeper goal and rotation before writes if membership cannot be resolved", async () => {
    h.tierFailure = true;
    const { recordGoal, endGameAndRotate } = await import("@/lib/session-arena.functions");
    await expect(call(recordGoal, { session_id: session, side: "left" })).rejects.toThrow("MEMBERSHIP_RESOLUTION_FAILED");
    await expect(call(endGameAndRotate, { session_id: session, winner_side: "draw" })).rejects.toThrow("MEMBERSHIP_RESOLUTION_FAILED");
    expect(h.writes).toEqual([]);
  });

  it("denies an ordinary public-session viewer's controller request before privileged reads", async () => {
    h.scorekeeper = false;
    const { recordGoal, appointScorekeeper } = await import("@/lib/session-arena.functions");
    await expect(call(recordGoal, { session_id: session, side: "left" })).rejects.toThrow("ARENA_CONTROL_REQUIRED");
    await expect(call(appointScorekeeper, { session_id: session, user_id: request })).rejects.toThrow("HOST_ONLY");
    expect(h.events).not.toContain(`tier:admin:${host}`);
    expect(h.writes).toEqual([]);
  });

  it("fails closed when the controller authorization RPC errors", async () => {
    h.controlError = true;
    const { recordGoal } = await import("@/lib/session-arena.functions");
    await expect(call(recordGoal, { session_id: session, side: "left" })).rejects.toThrow("ARENA_CONTROL_REQUIRED");
    expect(h.events).not.toContain(`tier:admin:${host}`);
    expect(h.writes).toEqual([]);
  });

  it("keeps host-only scorekeeper removal available when membership resolution fails", async () => {
    h.tierFailure = true;
    const { removeScorekeeper } = await import("@/lib/session-arena.functions");
    expect(await call(removeScorekeeper, { session_id: session, user_id: caller }, host)).toEqual({ ok: true });
    expect(h.events.filter((event) => event.startsWith("tier:"))).toEqual([]);
    expect(h.writes).toContain("session_scorekeepers");
  });

  it("retains paid goal attribution for an authorized scorekeeper", async () => {
    const { recordGoal } = await import("@/lib/session-arena.functions");
    await call(recordGoal, { session_id: session, side: "left", scorer_user_id: caller });
    expect(h.inserts).toContainEqual(expect.objectContaining({ table: "session_goals", value: expect.objectContaining({ scorer_user_id: caller }) }));
  });

  it("lets an authorized scorekeeper see paid call capability without exposing the host tier", async () => {
    const { getCallReport } = await import("@/lib/bland-calls.functions");
    const result = await call(getCallReport, { session_id: session });
    expect(result.allowance).toMatchObject({ has_pro: true, tier: null });
    expect(h.events).toContain(`tier:admin:${host}`);
  });

  it("refuses a non-scorekeeper before privileged call-tier resolution", async () => {
    h.scorekeeper = false;
    const { getCallReport, placeConfirmCall } = await import("@/lib/bland-calls.functions");
    await expect(call(getCallReport, { session_id: session })).rejects.toThrow("Forbidden");
    await expect(call(placeConfirmCall, { session_id: session, user_id: caller, try_number: 1 })).rejects.toThrow("Forbidden");
    expect(h.events).not.toContain(`tier:admin:${host}`);
  });

  it("allows an authorized scorekeeper through the Pro call gate without contacting a provider", async () => {
    const saved = process.env.BLAND_API_KEY;
    delete process.env.BLAND_API_KEY;
    try {
      const { placeConfirmCall } = await import("@/lib/bland-calls.functions");
      const result = await call(placeConfirmCall, { session_id: session, user_id: caller, try_number: 1 });
      expect(result).toMatchObject({ ok: false, skipped: "no_api_key" });
      expect(h.events).toContain(`tier:admin:${host}`);
    } finally {
      if (saved === undefined) delete process.env.BLAND_API_KEY;
      else process.env.BLAND_API_KEY = saved;
    }
  });

  it("lets a fixture captain reject a switch without a cross-user tier lookup", async () => {
    const { decideTeamSwitch } = await import("@/lib/session-fixtures.functions");
    const result = await call(decideTeamSwitch, { request_id: request, decision: "rejected" });
    expect(result).toEqual({ ok: true });
    expect(h.events.filter((event) => event.startsWith("tier:"))).toEqual([]);
  });
});
