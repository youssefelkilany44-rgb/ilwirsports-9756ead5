/**
 * LG-2 · Spec 024 FR-029 / FR-030 on EVERY league create path.
 *
 * FR-029: "With the toggle OFF, only ILWIR staff MUST create leagues."
 * FR-030: "With the toggle ON, a club-created league MUST be saved with `leagues.review_status` pending and
 *          MUST NOT be public until staff approve it."
 *
 * The bug this file pins: the toggle was enforced only by /leagues/new (club-league-create.functions.ts).
 * `createLeague`, `createFlexLeague` and `createOrganizerLeague` are separate doors into the same table and
 * each one let a non-staff organizer create an APPROVED league while the switch was OFF.
 *
 * These are behaviour tests: each path is invoked through its real handler with a fake database, so a path
 * that forgets the gate fails here by name. One source sweep at the bottom catches a NEW caller that forgets
 * the gate, which is the failure mode that created this bug.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const REFUSED = "Leagues are created by ILWIR";
const ORGANIZER_REQUIRED = /approved ILWIR Organizer/;
const CLUB = "club-owner-1";
const ORGANIZER = "organizer-1";
const STAFF = "staff-1";
const STRANGER = "stranger-1";

/**
 * The whole fake database lives in one hoisted block: vi.mock factories run before module scope, so anything
 * they close over must exist at hoist time.
 */
const env = vi.hoisted(() => {
  const h = {
    roles: {} as Record<string, string[]>,
    canOrganize: {} as Record<string, boolean>,
    clubOwner: {} as Record<string, boolean>,
    /** null = no feature_flags row (OFF, fail closed); "throw" = read error (OFF). */
    flag: null as null | { enabled: unknown } | "throw",
    leagues: [] as Array<Record<string, any>>,
    writes: [] as Array<{ table: string; op: string; values?: any }>,
    rpcCalls: [] as Array<{ name: string; args: any }>,
    /** Simulates the atomic create RPC failing before commit. */
    rpcFails: false,
    seq: 0,
    /** The MCP staff guard result, toggled per test. */
    mcpStaff: true,
    mcpTokens: new Map<string, string>(),
  };

  function reset() {
    h.roles = { "staff-1": ["tournament_manager"] };
    h.canOrganize = { "club-owner-1": true, "organizer-1": true };
    h.clubOwner = { "club-owner-1": true };
    h.flag = null;
    h.leagues = [];
    h.writes = [];
    h.rpcCalls = [];
    h.rpcFails = false;
    h.seq = 0;
    h.mcpStaff = true;
    h.mcpTokens.clear();
  }

  /** A chainable PostgREST-shaped fake that only models what the create paths actually touch. */
  function fakeFrom(table: string) {
    const filters: Array<[string, any]> = [];
    let op: "select" | "update" | "insert" | "delete" = "select";
    let values: any = null;
    let wantCount = false;
    const matched = () =>
      (table === "leagues" ? h.leagues : []).filter((row) =>
        filters.every(([key, want]) =>
          Array.isArray(want) ? want.includes(row[key]) : row[key] === want,
        ),
      );
    const valueOf = (key: string) => filters.find(([k]) => k === key)?.[1];

    const api: any = {
      select: (_columns?: string, opts?: { count?: string }) => {
        if (opts?.count) wantCount = true;
        return api;
      },
      eq: (key: string, value: any) => {
        filters.push([key, value]);
        return api;
      },
      in: (key: string, list: any[]) => {
        filters.push([key, list]);
        return api;
      },
      order: () => api,
      limit: () => api,
      update: (next: any) => {
        op = "update";
        values = next;
        h.writes.push({ table, op, values: next });
        return api;
      },
      insert: (next: any) => {
        op = "insert";
        values = next;
        h.writes.push({ table, op, values: next });
        if (table === "leagues") {
          h.seq += 1;
          const row = {
            id: `league-${h.seq}`,
            status: "draft",
            review_status: "approved",
            ...next,
          };
          h.leagues.push(row);
          return { ...api, single: async () => ({ data: row, error: null }) };
        }
        return api;
      },
      delete: () => {
        op = "delete";
        h.writes.push({ table, op });
        return api;
      },
      maybeSingle: async () => {
        if (table === "feature_flags") {
          if (h.flag === "throw") throw new Error("flag read blew up");
          return { data: h.flag, error: null };
        }
        if (table === "profiles") {
          const id = String(valueOf("id"));
          return { data: { can_organize: h.canOrganize[id] === true }, error: null };
        }
        return { data: matched()[0] ?? null, error: null };
      },
      single: async () => ({ data: matched()[0] ?? null, error: null }),
      then: (resolve: any, reject: any) => Promise.resolve(settle()).then(resolve, reject),
    };

    function settle() {
      if (table === "clubs") {
        const owner = String(valueOf("owner_id"));
        return { count: h.clubOwner[owner] ? 1 : 0, data: null, error: null };
      }
      if (table === "leagues" && op === "update") {
        if (values?.review_status === "pending_review") {
          const rows = matched();
          for (const row of rows) row.review_status = "pending_review";
          return { data: rows.map((row) => ({ id: row.id })), error: null };
        }
        return { data: matched().map((row) => ({ id: row.id })), error: null };
      }
      if (table === "leagues" && op === "delete") {
        const doomed = matched();
        h.leagues = h.leagues.filter((row) => !doomed.includes(row));
        return { data: null, error: null };
      }
      if (wantCount) return { count: 0, data: null, error: null };
      return { data: matched(), error: null };
    }

    return api;
  }

  const adminClient = {
    from: (table: string) => fakeFrom(table),
    rpc: async (name: string, args: Record<string, any> = {}) => {
      h.rpcCalls.push({ name, args });
      if (name === "has_role") {
        return {
          data: (h.roles[String(args._user_id)] ?? []).includes(String(args._role)),
          error: null,
        };
      }
      if (name === "create_league_with_lifecycle_audit_v2") {
        if (h.rpcFails) return { data: null, error: { message: "create failed" } };
        h.seq += 1;
        const row = {
          id: `league-${h.seq}`,
          name: args.p_name,
          slug: args.p_slug,
          status: "draft",
          review_status: args.p_review_status,
        };
        h.leagues.push(row);
        return { data: { ok: true, league: row }, error: null };
      }
      if (name === "create_season_with_lifecycle_audit") {
        return { data: { ok: true, season: { id: `season-${++h.seq}` } }, error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  };

  function callerClient(userId: string) {
    return {
      from: (table: string) => fakeFrom(table),
      rpc: async (name: string, args: Record<string, any> = {}) => {
        h.rpcCalls.push({ name, args });
        if (name === "has_role") {
          return { data: (h.roles[userId] ?? []).includes(String(args._role)), error: null };
        }
        if (name === "is_league_staff") return { data: false, error: null };
        return { data: null, error: { message: `unexpected rpc ${name}` } };
      },
    };
  }

  return { h, reset, fakeFrom, adminClient, callerClient };
});

const h = env.h;
const adminClient = env.adminClient;
const callerClient = env.callerClient;

beforeEach(env.reset);

const createRpcCalls = () =>
  h.rpcCalls.filter((call) => call.name === "create_league_with_lifecycle_audit_v2");

vi.mock("@tanstack/react-start", () => {
  const chain = (): any => {
    const c: any = { middleware: () => c, inputValidator: () => c, handler: (fn: unknown) => fn };
    return c;
  };
  return { createServerFn: () => chain(), useServerFn: (fn: unknown) => fn };
});
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: () => null,
  getRequestIP: () => null,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: env.adminClient }));
vi.mock("@/lib/bell-notification.server", () => ({
  createBellNotification: async () => undefined,
}));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: async () => null }));
vi.mock("@/lib/entry-checkout.server", () => ({
  startEntryCheckout: async () => ({}),
  entryTag: () => "tag",
  ENTRY_TAG_LEAGUE: "league",
}));
vi.mock("@/lib/tournaments.functions", () => ({
  notifyClubCompetitionPublished: async () => undefined,
}));
vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: async () => undefined }));
vi.mock("@/lib/commission", () => ({ resolveCommissionBpsForOrganizer: async () => 500 }));
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayRuntime: () => ({ mode: "sandbox" }),
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  requireStaff: async () =>
    env.h.mcpStaff
      ? { ok: true, userId: "staff-1", role: "tournament_manager" }
      : {
          ok: false,
          code: "forbidden",
          error: "Staff access required — this tool is restricted to authorized staff roles.",
        },
  guardStaffError: () => ({
    content: [{ type: "text", text: "[forbidden] Staff access required." }],
    structuredContent: { error: { code: "forbidden", message: "Staff access required." } },
    isError: true,
  }),
}));
vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseServiceRole: () => env.adminClient,
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (state: unknown) => JSON.stringify(state),
  issueConfirmToken: ({ target, fingerprint }: { target: string; fingerprint: string }) => {
    const token = `life-${++env.h.seq}`;
    env.h.mcpTokens.set(token, `${target}|${fingerprint}`);
    return token;
  },
  redeemConfirmTokens: async (
    _sb: unknown,
    input: { entries: Array<{ token: string; target: string; fingerprint: string }> },
  ) => {
    const entry = input.entries[0];
    const known = env.h.mcpTokens.get(entry.token);
    if (!known || known !== `${entry.target}|${entry.fingerprint}`)
      return { ok: false, code: "confirm_token_invalid" };
    env.h.mcpTokens.delete(entry.token);
    return { ok: true };
  },
}));

import { createLeague } from "@/lib/leagues.functions";
import { createFlexLeague } from "@/lib/flex-leagues.functions";
import { createOrganizerLeague } from "@/lib/organizer.functions";
import { createClubLeague } from "@/lib/leagues/club-league-create.functions";
import { seedSeasonOneLeagues } from "@/lib/admin-leagues.functions";
import { createLeagueWithLifecycleAudit } from "@/lib/leagues/lifecycle-create.server";
import lifecycleTool from "@/lib/mcp/tools/staff-manage-league-lifecycle";

const as = (userId: string) => ({ supabase: callerClient(userId), userId });

const teamInput = { name: "Klang Futsal League", sport: "futsal", city: "Klang" };
const flexInput = {
  name: "Klang Flex Ladder",
  slug: "klang-flex-ladder",
  sport: "badminton",
  format: "flex_singles" as const,
};
const organizerInput = { name: "Klang Organizer League", sport: "futsal", format: "team" };
const clubInput = { name: "Klang Club League", sport: "futsal" };

/** Calls the real server-fn handler (createServerFn is mocked to return the handler itself). */
const call = (fn: unknown, data: unknown, who: string) =>
  (fn as (arg: { data: unknown; context: unknown }) => Promise<any>)({ data, context: as(who) });

async function runMcp(input: Record<string, unknown>) {
  const result: any = await (
    lifecycleTool as unknown as {
      handler: (i: unknown, c: unknown) => Promise<any>;
    }
  ).handler(input, {});
  return result;
}

const mcpPayload = (result: any) => JSON.parse(result.content[0].text);

describe("FR-029 · switch OFF: a club cannot create a league on ANY path", () => {
  it("createLeague (src/lib/leagues.functions.ts)", async () => {
    h.flag = null;
    await expect(call(createLeague, teamInput, CLUB)).rejects.toThrow(REFUSED);
    expect(createRpcCalls()).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("createFlexLeague (src/lib/flex-leagues.functions.ts)", async () => {
    h.flag = null;
    await expect(call(createFlexLeague, flexInput, CLUB)).rejects.toThrow(REFUSED);
    expect(createRpcCalls()).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("createOrganizerLeague (src/lib/organizer.functions.ts)", async () => {
    h.flag = null;
    await expect(call(createOrganizerLeague, organizerInput, ORGANIZER)).rejects.toThrow(REFUSED);
    expect(h.writes.filter((write) => write.table === "leagues")).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("createClubLeague (/leagues/new)", async () => {
    h.flag = null;
    await expect(call(createClubLeague, clubInput, CLUB)).rejects.toThrow(REFUSED);
    expect(createRpcCalls()).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("staff MCP league.create (src/lib/mcp/tools/staff-manage-league-lifecycle.ts) refuses a non-staff caller", async () => {
    env.h.mcpStaff = false;
    h.flag = null;
    const result = await runMcp({
      action: "league.create",
      confirm: true,
      create: { name: "MCP League", slug: "mcp-league", sport: "futsal", format: "team" },
    });
    expect(result.isError).toBe(true);
    expect(createRpcCalls()).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("seedSeasonOneLeagues (src/lib/admin-leagues.functions.ts) refuses a non-admin caller", async () => {
    h.flag = null;
    await expect(call(seedSeasonOneLeagues, undefined, CLUB)).rejects.toThrow(
      /admin role required/,
    );
    expect(h.writes.filter((write) => write.table === "leagues")).toHaveLength(0);
  });
});

describe("FR-030 · switch ON: a club-created league is saved pending_review", () => {
  it("sends the required pending status in the atomic create instead of a later update", async () => {
    h.flag = { enabled: true };
    await call(createLeague, teamInput, CLUB);
    expect(createRpcCalls()[0]?.args.p_review_status).toBe("pending_review");
    expect(h.writes.some((w) => w.table === "leagues" && w.values?.review_status === "pending_review")).toBe(false);
  });

  it("createLeague saves the league pending_review", async () => {
    h.flag = { enabled: true };
    const row = await call(createLeague, teamInput, CLUB);
    expect(createRpcCalls()).toHaveLength(1);
    expect(row.id).toBe("league-1");
    expect(h.leagues[0].review_status).toBe("pending_review");
    expect(
      h.writes.some((w) => w.table === "leagues" && w.values?.review_status === "pending_review"),
    ).toBe(false);
  });

  it("createFlexLeague saves the league pending_review", async () => {
    h.flag = { enabled: true };
    await call(createFlexLeague, flexInput, CLUB);
    expect(createRpcCalls()).toHaveLength(1);
    expect(h.leagues[0].review_status).toBe("pending_review");
  });

  it("createOrganizerLeague saves the league pending_review at insert", async () => {
    h.flag = { enabled: true };
    const result = await call(createOrganizerLeague, organizerInput, ORGANIZER);
    expect(result).toMatchObject({ ok: true, reviewStatus: "pending_review" });
    const inserted = h.writes.find((write) => write.table === "leagues" && write.op === "insert");
    expect(inserted?.values?.review_status).toBe("pending_review");
  });

  it("createClubLeague saves the league pending_review", async () => {
    h.flag = { enabled: true };
    const result = await call(createClubLeague, clubInput, CLUB);
    expect(result).toMatchObject({ reviewStatus: "pending_review" });
    expect(h.leagues[0].review_status).toBe("pending_review");
  });
});

describe("FR-029 · staff are the exception", () => {
  it("competition staff create an approved league with the switch OFF", async () => {
    h.flag = null;
    const row = await call(createLeague, teamInput, STAFF);
    expect(createRpcCalls()).toHaveLength(1);
    expect(row.id).toBe("league-1");
    expect(h.leagues[0].review_status).toBe("approved");
    expect(h.writes.some((w) => w.values?.review_status === "pending_review")).toBe(false);
  });

  it("staff create through the MCP tool with the switch OFF", async () => {
    h.flag = null;
    const create = {
      name: "MCP Staff League",
      slug: "mcp-staff-league",
      sport: "futsal",
      format: "team",
    };
    const preview = mcpPayload(await runMcp({ action: "league.create", confirm: true, create }));
    const confirmed = mcpPayload(
      await runMcp({
        action: "league.create",
        confirm: true,
        create,
        confirm_token: preview.confirm_token,
      }),
    );
    expect(confirmed).toMatchObject({ ok: true, mode: "confirmed" });
    expect(createRpcCalls()).toHaveLength(1);
    expect(h.leagues[0].review_status).toBe("approved");
  });
});

describe("a non-club member cannot create, even with the switch ON", () => {
  it("createLeague refuses a caller with no organizer capability and no club", async () => {
    h.flag = { enabled: true };
    await expect(call(createLeague, teamInput, STRANGER)).rejects.toThrow(ORGANIZER_REQUIRED);
    expect(createRpcCalls()).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("createClubLeague reports not_eligible on the policy the page renders", async () => {
    const { getClubLeaguePolicy } = await import("@/lib/leagues/club-league-create.functions");
    h.flag = { enabled: true };
    const policy = await (
      getClubLeaguePolicy as unknown as (arg: { context: unknown }) => Promise<any>
    )({
      context: as(STRANGER),
    });
    expect(policy).toEqual({ canCreate: false, reason: "not_eligible" });
  });
});

describe("the shared seam cannot be skipped", () => {
  it("the create engine refuses a call that carries no grant", async () => {
    await expect(
      createLeagueWithLifecycleAudit({
        ...teamInput,
        slug: "no-grant",
        format: "team",
        actorId: CLUB,
      } as any),
    ).rejects.toThrow(/grant/i);
    expect(createRpcCalls()).toHaveLength(0);
    expect(h.leagues).toHaveLength(0);
  });

  it("a grant for a different actor is refused", async () => {
    const { assertMayCreateLeague } = await import("@/lib/leagues/lifecycle-create.server");
    h.flag = { enabled: true };
    const grant = await assertMayCreateLeague(callerClient(CLUB) as any, CLUB);
    await expect(
      createLeagueWithLifecycleAudit({
        ...teamInput,
        slug: "wrong-actor",
        format: "team",
        actorId: STRANGER,
        grant,
      } as any),
    ).rejects.toThrow(/grant/i);
    expect(createRpcCalls()).toHaveLength(0);
  });

  it("when the atomic create fails no league is saved and no later write runs", async () => {
    h.flag = { enabled: true };
    h.rpcFails = true;
    await expect(call(createLeague, teamInput, CLUB)).rejects.toThrow(/Could not create the competition/);
    expect(h.leagues).toHaveLength(0);
    expect(h.writes.some((w) => w.table === "leagues")).toBe(false);
  });

  it("every module that calls the create engine also goes through the gate (source sweep)", () => {
    const root = process.cwd();
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry)) files.push(path);
      }
    };
    walk(join(root, "src", "lib"));
    const offenders: string[] = [];
    for (const file of files) {
      if (file.endsWith("lifecycle-create.server.ts")) continue;
      const source = readFileSync(file, "utf8");
      if (!source.includes("createLeagueWithLifecycleAudit(")) continue;
      const gated =
        /assertMayCreateLeague|authorizeLeagueCreate/.test(source) && /grant/.test(source);
      if (!gated) offenders.push(file.slice(root.length + 1).replace(/\\/g, "/"));
    }
    expect(offenders).toEqual([]);
  });

  it("a season is only public under an approved parent league, so season create is not a league bypass", () => {
    const migration = readFileSync(
      join(process.cwd(), "supabase/migrations/20261026090100_league_lifecycle_guarded_delete.sql"),
      "utf8",
    );
    const policy = migration.slice(migration.indexOf('CREATE POLICY "seasons public read"'));
    expect(policy.slice(0, 1200)).toContain("l.review_status = 'approved'");
    expect(policy.slice(0, 1200)).toContain("l.status <> 'draft'::public.league_status");
  });
});
