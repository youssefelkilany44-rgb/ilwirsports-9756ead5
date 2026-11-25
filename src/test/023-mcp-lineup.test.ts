/* eslint-disable @typescript-eslint/no-explicit-any -- the test fakes model an untyped Supabase client and the tool results are read as JSON */
/**
 * 023 T18 (FR-017, SC-7): the lineup MCP tools.
 *
 * The REAL lineup.server.ts, session-host-ops guard, confirm-token helper and tool modules run here. Only the
 * database is replaced: a small in-memory client that enforces the same RPC guards the database does
 * (host or admin, active participant, slot taken, whatsapp host check). Local evidence only; the target
 * database and the deployed browser are separate proof.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { formationsFor } from "@/lib/lineup/formations";
import hostGetLineup from "@/lib/mcp/tools/host-get-lineup";
import hostSetLineup from "@/lib/mcp/tools/host-set-lineup";
import hostMovePlayer from "@/lib/mcp/tools/host-move-player";
import hostSetWhatsappGroup from "@/lib/mcp/tools/host-set-whatsapp-group";
import getSessionLineup from "@/lib/mcp/tools/get-session-lineup";
import pickMyLineupSpot from "@/lib/mcp/tools/pick-my-lineup-spot";
import hostSessionOptions from "@/lib/mcp/tools/host-session-options";
import hostCreateSession from "@/lib/mcp/tools/host-create-session";

const H = vi.hoisted(() => {
  const state: { db: Record<string, any[]>; createSessionCore: ReturnType<typeof vi.fn> } = {
    db: {},
    createSessionCore: vi.fn(),
  };
  return {
    state,
    clientFor: (_key: string, _opts: unknown): any => ({}),
    serviceClient: (): any => ({}),
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, key: string, opts: any) => H.clientFor(key, opts),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (...args: unknown[]) => (H.serviceClient() as any).from(...args),
    rpc: (...args: unknown[]) => (H.serviceClient() as any).rpc(...args),
  },
}));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn(async () => undefined) }));
vi.mock("@/lib/sessions.functions", () => ({
  createSessionCore: (...args: unknown[]) => H.state.createSessionCore(...args),
}));

// ---------- in-memory database ----------
const HOST = "00000000-0000-4000-8000-000000000001";
const ADMIN = "00000000-0000-4000-8000-000000000002";
const STRANGER = "00000000-0000-4000-8000-000000000003";
const PLAYER_A = "00000000-0000-4000-8000-0000000000a1";
const PLAYER_B = "00000000-0000-4000-8000-0000000000b1";
const SITI_1 = "00000000-0000-4000-8000-0000000000c1";
const SITI_2 = "00000000-0000-4000-8000-0000000000c2";
const SESSION = "11111111-1111-4111-8111-111111111111";
const FUTSAL = "22222222-2222-4222-8222-222222222222";
const WHATSAPP = "https://chat.whatsapp.com/ABCDEFGHIJK12345";

function seed(): Record<string, any[]> {
  return {
    sports: [
      { id: FUTSAL, slug: "futsal", name: "Futsal" },
      { id: "33333333-3333-4333-8333-333333333333", slug: "badminton", name: "Badminton" },
    ],
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        title: "Futsal Night",
        sport_id: FUTSAL,
        play_format: "5v5",
        capacity: 10,
        fee_cents: 0,
        currency: "MYR",
        visibility: "public",
        access: "open",
        status: "upcoming",
        start_at: "2099-01-01T19:00:00+08:00",
        end_at: "2099-01-01T21:00:00+08:00",
        slug: "futsal-night",
        joins_locked: false,
      },
    ],
    session_lineup_settings: [
      {
        session_id: SESSION,
        enabled: true,
        team_count: 2,
        formation: "1-2-1",
        position_limits: { GK: 1, FIXO: 1, ALA: 1, ALA2: 1, PIVO: 1, SUB: 0 },
        teams: [
          { index: 0, name: "Team Green", color: "green" },
          { index: 1, name: "Team Gold", color: "gold" },
        ],
      },
    ],
    session_lineup_spots: [
      { session_id: SESSION, team_index: 0, slot_key: "FIXO", user_id: PLAYER_A },
      { session_id: SESSION, team_index: 1, slot_key: "PIVO", user_id: PLAYER_B },
    ],
    session_participants: [
      { session_id: SESSION, user_id: PLAYER_A, status: "joined" },
      { session_id: SESSION, user_id: PLAYER_B, status: "joined" },
      { session_id: SESSION, user_id: SITI_1, status: "joined" },
      { session_id: SESSION, user_id: SITI_2, status: "joined" },
    ],
    profiles: [
      { id: HOST, display_name: "Host Yusuf", phone: "+60120000001", email: "host@example.com" },
      { id: PLAYER_A, display_name: "Ahmad", phone: "+60123456789", email: "ahmad@example.com" },
      { id: PLAYER_B, display_name: "Badrul", phone: "+60129876543", email: "badrul@example.com" },
      { id: SITI_1, display_name: "Siti", phone: "+60111111111", email: "siti1@example.com" },
      { id: SITI_2, display_name: "siti  ", phone: "+60122222222", email: "siti2@example.com" },
    ].map((profile) => ({ ...profile, avatar_url: null, display_tier: null })),
    session_private_links: [],
    participant_payments: [],
    user_roles: [{ user_id: ADMIN, role: "admin" }],
    mcp_confirm_token_uses: [],
    admin_audit_log: [],
    store_audit_log: [],
  };
}

function isAdminOrHost(actor: string | null, sessionId: string): boolean {
  if (!actor) return false;
  const session = H.state.db.sessions.find((s) => s.id === sessionId);
  if (session?.host_id === actor) return true;
  return H.state.db.user_roles.some((r) => r.user_id === actor && r.role === "admin");
}

function makeClient(actor: string | null, service: boolean) {
  const db = () => H.state.db;

  /** Mirrors host_set_lineup_settings (20261026130000) on the fake tables. */
  const applyLineupSettings = (args: Record<string, any>) => {
    if (!isAdminOrHost(actor, args.p_session_id))
      return { data: null, error: { message: "NOT_HOST" } };
    // Mirrors the migration: a player on a removed team blocks the change, and every
    // remaining team must still fit its active SUBs plus the players whose slot vanishes.
    const active = (userId: string) =>
      db().session_participants.some(
        (p) =>
          p.session_id === args.p_session_id &&
          p.user_id === userId &&
          ["joined", "attended"].includes(p.status),
      );
    const spots = db().session_lineup_spots.filter((s) => s.session_id === args.p_session_id);
    if (spots.some((s) => s.team_index >= args.p_team_count && active(s.user_id))) {
      return { data: null, error: { message: "TEAM_IN_USE" } };
    }
    const nextLimits = args.p_position_limits as Record<string, number>;
    const subCap = Number(nextLimits.SUB ?? 0);
    for (let t = 0; t < args.p_team_count; t += 1) {
      const needed = spots.filter(
        (s) =>
          s.team_index === t &&
          active(s.user_id) &&
          (s.slot_key === "SUB" || !(s.slot_key in nextLimits)),
      ).length;
      if (needed > subCap) return { data: null, error: { message: "SUB_CAP_FULL" } };
    }
    const row = {
      session_id: args.p_session_id,
      enabled: args.p_enabled ?? true,
      team_count: args.p_team_count,
      formation: args.p_formation,
      position_limits: args.p_position_limits,
      teams: args.p_teams,
    };
    const i = db().session_lineup_settings.findIndex((r) => r.session_id === args.p_session_id);
    if (i >= 0) db().session_lineup_settings[i] = row;
    else db().session_lineup_settings.push(row);
    return { data: { moved: [] }, error: null };
  };

  const rpc = async (name: string, args: Record<string, any>) => {
    switch (name) {
      case "has_role":
        return {
          data: db().user_roles.some((r) => r.user_id === args._user_id && r.role === args._role),
          error: null,
        };
      case "host_set_lineup_settings":
        return applyLineupSettings(args);
      case "host_set_lineup_settings_with_capacity": {
        // Mirrors 20261104090000: the seated players are counted first, the
        // shipped settings RPC runs, and only then is the capacity written.
        if (!isAdminOrHost(actor, args.p_session_id))
          return { data: null, error: { message: "NOT_HOST" } };
        if (
          args.p_capacity == null ||
          !Number.isInteger(args.p_capacity) ||
          args.p_capacity < 1 ||
          args.p_capacity > 999
        )
          return { data: null, error: { message: "INVALID_CAPACITY" } };
        const occupied = db().session_participants.filter(
          (p) => p.session_id === args.p_session_id && ["joined", "attended"].includes(p.status),
        ).length;
        if (args.p_capacity < occupied)
          return { data: null, error: { message: "CAPACITY_BELOW_OCCUPIED" } };
        const applied = applyLineupSettings(args);
        if (applied.error) return applied;
        const session = db().sessions.find((s) => s.id === args.p_session_id);
        if (session) session.capacity = args.p_capacity;
        return {
          data: { ...(applied.data as any), capacity: args.p_capacity, occupied },
          error: null,
        };
      }
      case "claim_lineup_spot": {
        const participant = db().session_participants.find(
          (p) =>
            p.session_id === args.p_session_id &&
            p.user_id === actor &&
            ["joined", "attended"].includes(p.status),
        );
        if (!participant) return { data: null, error: { message: "NOT_PARTICIPANT" } };
        const taken = db().session_lineup_spots.find(
          (s) =>
            s.session_id === args.p_session_id &&
            s.team_index === args.p_team_index &&
            s.slot_key === args.p_slot_key &&
            s.user_id !== actor,
        );
        if (taken) return { data: null, error: { message: "SLOT_TAKEN" } };
        const spots = db().session_lineup_spots;
        for (let i = spots.length - 1; i >= 0; i -= 1) {
          if (spots[i].session_id === args.p_session_id && spots[i].user_id === actor)
            spots.splice(i, 1);
        }
        spots.push({
          session_id: args.p_session_id,
          team_index: args.p_team_index,
          slot_key: args.p_slot_key,
          user_id: actor,
        });
        return { data: {}, error: null };
      }
      case "host_move_lineup_spot": {
        if (!isAdminOrHost(args.p_actor, args.p_session_id))
          return { data: null, error: { message: "NOT_HOST" } };
        const spots = db().session_lineup_spots;
        const i = spots.findIndex(
          (s) => s.session_id === args.p_session_id && s.user_id === args.p_user_id,
        );
        const row = {
          session_id: args.p_session_id,
          team_index: args.p_team_index,
          slot_key: args.p_slot_key,
          user_id: args.p_user_id,
        };
        if (i >= 0) spots[i] = row;
        else spots.push(row);
        return { data: {}, error: null };
      }
      case "host_set_session_whatsapp_link": {
        if (!isAdminOrHost(actor, args.p_session_id))
          return { data: null, error: { message: "NOT_HOST" } };
        const links = db().session_private_links;
        const i = links.findIndex((l) => l.session_id === args.p_session_id);
        const row = { session_id: args.p_session_id, whatsapp_group_url: args.p_url ?? null };
        if (i >= 0) links[i] = row;
        else links.push(row);
        return { data: { saved: Boolean(args.p_url) }, error: null };
      }
      default:
        return { data: null, error: { message: `unknown rpc ${name}` } };
    }
  };

  const from = (table: string) => {
    const filters: Array<(r: any) => boolean> = [];
    let order = null as { col: string; asc: boolean } | null;
    let limit = null as number | null;
    let exactCount = false;
    let pending = null as { kind: "insert" | "update"; payload: any } | null;

    const run = (): { data: any; error: any; count?: number | null } => {
      const rows = (db()[table] ??= []);
      if (pending?.kind === "insert") {
        if (
          table === "mcp_confirm_token_uses" &&
          rows.some((r) => r.nonce === pending!.payload.nonce)
        ) {
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        }
        if (table === "store_audit_log" && (H as any).failAudit) {
          return { data: null, error: { code: "XX000", message: "audit down" } };
        }
        const row = { ...pending.payload };
        rows.push(row);
        return { data: row, error: null };
      }
      let matches = rows.filter((r) => filters.every((f) => f(r)));
      if (pending?.kind === "update") {
        matches.forEach((r) => Object.assign(r, pending!.payload));
        return { data: matches, error: null };
      }
      if (order) {
        const { col, asc } = order;
        matches = [...matches].sort(
          (a, b) => (String(a[col] ?? "") < String(b[col] ?? "") ? -1 : 1) * (asc ? 1 : -1),
        );
      }
      const count = exactCount ? matches.length : null;
      if (limit !== null) matches = matches.slice(0, limit);
      return { data: matches, error: null, count };
    };

    const api: any = {
      select: (_columns?: string, options?: { count?: string }) => {
        exactCount = options?.count === "exact";
        return api;
      },
      eq: (col: string, value: unknown) => {
        filters.push((r) => r[col] === value);
        return api;
      },
      in: (col: string, values: unknown[]) => {
        filters.push((r) => values.includes(r[col]));
        return api;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        order = { col, asc: opts?.ascending !== false };
        return api;
      },
      limit: (n: number) => {
        limit = n;
        return api;
      },
      insert: (payload: any) => {
        pending = { kind: "insert", payload };
        return api;
      },
      update: (payload: any) => {
        pending = { kind: "update", payload };
        return api;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error };
      },
      single: async () => {
        const r = run();
        return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error };
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return api;
  };

  return {
    from,
    rpc,
    auth: { getUser: async () => ({ data: { user: actor ? { id: actor } : null }, error: null }) },
    storage: {
      from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: "unused" } }) }),
    },
  };
}

function ctxFor(userId: string | null): ToolContext {
  return {
    isAuthenticated: () => userId !== null,
    getUserId: () => userId,
    getToken: () => userId ?? "",
  } as unknown as ToolContext;
}

/** The structured payload of a tool result: the first key of the structured content, or the error. */
function body(result: any): any {
  const sc = result.structuredContent;
  if (result.isError) return { error: true, code: sc?.error?.code, message: sc?.error?.message };
  const key = Object.keys(sc)[0];
  return sc[key];
}

function errorCode(result: any): string | null {
  return result.isError ? result.structuredContent.error.code : null;
}

function allText(result: any): string {
  return JSON.stringify(result.structuredContent) + JSON.stringify(result.content ?? []);
}

const NO_PERSONAL_DATA = [
  /\+60\d/,
  /@example\.com/,
  /chat\.whatsapp\.com/,
  /\bphone\b/i,
  /\bemail\b/i,
];

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  H.state.db = seed();
  (H as any).failAudit = false;
  H.state.createSessionCore.mockReset();
  H.clientFor = (key: string, opts: any) => {
    if (key === "service-key") return makeClient(null, true);
    const auth: string = opts?.global?.headers?.Authorization ?? "";
    return makeClient(auth.replace("Bearer ", "") || null, false);
  };
  H.serviceClient = () => makeClient(null, true);
});

/**
 * Replays a spent token against the state it was minted for. The lineup has changed since, so the
 * fingerprint alone would say "stale"; restoring the snapshot isolates the single-use ledger.
 */
async function replayAgainstRestoredState(
  tool: any,
  args: Record<string, unknown>,
  actor: string,
  snapshot: string,
) {
  // The spent-token ledger is kept: only the lineup and audit state goes back to the previewed snapshot.
  const ledger = H.state.db.mcp_confirm_token_uses;
  H.state.db = { ...JSON.parse(snapshot), mcp_confirm_token_uses: ledger };
  return tool.handler(args, ctxFor(actor));
}

async function previewThenConfirm(tool: any, args: Record<string, unknown>, actor: string) {
  const preview = await tool.handler(args, ctxFor(actor));
  if (preview.isError) return { preview, confirm: null };
  const token = body(preview).confirm_token as string;
  const confirm = await tool.handler({ ...args, confirm_token: token }, ctxFor(actor));
  return { preview, confirm, token };
}

describe("host_set_lineup: preview, confirm, audit", () => {
  it("a preview changes nothing and returns a token and the players who would move", async () => {
    const before = JSON.stringify(H.state.db.session_lineup_settings);
    const result = await (hostSetLineup as any).handler(
      {
        session_id: SESSION,
        team_count: 3,
        formation: "1-2-1",
        team_names: ["Green", "Gold", "White"],
      },
      ctxFor(HOST),
    );
    expect(result.isError).toBeFalsy();
    expect(body(result).mode).toBe("preview");
    expect(body(result).confirm_token).toMatch(/^v2\./);
    expect(body(result).summary.team_count).toBe(3);
    expect(JSON.stringify(H.state.db.session_lineup_settings)).toBe(before);
    expect(H.state.db.admin_audit_log).toHaveLength(0);
  });

  it("enabled:false turns spot picking off through the same preview -> confirm path", async () => {
    const { preview, confirm } = await previewThenConfirm(
      hostSetLineup,
      { session_id: SESSION, team_count: 2, formation: "1-2-1", enabled: false },
      HOST,
    );
    expect(body(preview).summary.enabled).toBe(false);
    expect(confirm.isError).toBeFalsy();
    expect(H.state.db.session_lineup_settings[0].enabled).toBe(false);
  });

  it("confirm applies the settings and writes the lineup audit row", async () => {
    const { confirm } = await previewThenConfirm(
      hostSetLineup,
      {
        session_id: SESSION,
        team_count: 3,
        formation: "1-2-1",
        team_names: ["Green", "Gold", "White"],
      },
      HOST,
    );
    expect(confirm.isError).toBeFalsy();
    expect(body(confirm).mode).toBe("applied");
    expect(H.state.db.session_lineup_settings[0].team_count).toBe(3);
    expect(H.state.db.admin_audit_log.map((r) => r.action)).toContain("lineup.settings.update");
  });

  it("a reused confirm_token is refused and changes nothing more", async () => {
    const args = { session_id: SESSION, team_count: 3, formation: "1-2-1" };
    const { token } = await previewThenConfirm(hostSetLineup, args, HOST);
    const again = await (hostSetLineup as any).handler(
      { ...args, confirm_token: token },
      ctxFor(HOST),
    );
    expect(errorCode(again)).toBe("confirm_token_used");
  });

  it("a token is stale once the lineup changed after the preview", async () => {
    const args = { session_id: SESSION, team_count: 3, formation: "1-2-1" };
    const preview = await (hostSetLineup as any).handler(args, ctxFor(HOST));
    H.state.db.session_lineup_spots.push({
      session_id: SESSION,
      team_index: 1,
      slot_key: "FIXO",
      user_id: SITI_1,
    });
    const confirm = await (hostSetLineup as any).handler(
      { ...args, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(errorCode(confirm)).toBe("confirm_token_stale");
    expect(H.state.db.session_lineup_settings[0].team_count).toBe(2);
  });

  it("a non-host is refused and nothing is previewed or written", async () => {
    const result = await (hostSetLineup as any).handler(
      { session_id: SESSION, team_count: 3, formation: "1-2-1" },
      ctxFor(STRANGER),
    );
    expect(errorCode(result)).toBe("forbidden");
    expect(H.state.db.session_lineup_settings[0].team_count).toBe(2);
  });

  it("an admin may change another host's session", async () => {
    const { confirm } = await previewThenConfirm(
      hostSetLineup,
      { session_id: SESSION, team_count: 4, formation: "1-2-1" },
      ADMIN,
    );
    expect(confirm.isError).toBeFalsy();
    expect(H.state.db.session_lineup_settings[0].team_count).toBe(4);
  });

  it("refuses a formation that does not fit the sport and format", async () => {
    const result = await (hostSetLineup as any).handler(
      { session_id: SESSION, team_count: 2, formation: "4-3-3" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("INVALID_FORMATION");
  });
});

describe("host_set_lineup: bench size per team", () => {
  const base = { session_id: SESSION, team_count: 2, formation: "1-2-1" };

  it("previews the bench and writes nothing, then confirm stores it as position_limits.SUB", async () => {
    const before = JSON.stringify(H.state.db.session_lineup_settings);
    const preview = await (hostSetLineup as any).handler(
      { ...base, bench_per_team: 4 },
      ctxFor(HOST),
    );
    expect(body(preview).mode).toBe("preview");
    expect(body(preview).summary).toMatchObject({
      bench_per_team: 4,
      bench_source: "chosen",
      players_on_bench: 0,
    });
    expect(JSON.stringify(H.state.db.session_lineup_settings)).toBe(before);

    const confirm = await (hostSetLineup as any).handler(
      { ...base, bench_per_team: 4, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(body(confirm)).toMatchObject({ mode: "applied", bench_per_team: 4 });
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(4);
    expect(H.state.db.admin_audit_log.at(-1).after.bench_per_team).toBe(4);
  });

  it("an omitted bench previews and saves the capacity-derived default", async () => {
    H.state.db.sessions[0].capacity = 16; // floor(16 / 2) - 5 starters = 3
    const preview = await (hostSetLineup as any).handler(base, ctxFor(HOST));
    expect(body(preview).summary).toMatchObject({
      bench_per_team: 3,
      bench_source: "capacity default",
    });
    const confirm = await (hostSetLineup as any).handler(
      { ...base, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(confirm.isError).toBeFalsy();
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(3);
  });

  it("refuses a bench outside 0..99 before any preview token is issued", async () => {
    for (const bench of [-1, 100, 1.5]) {
      const result = await (hostSetLineup as any).handler(
        { ...base, bench_per_team: bench },
        ctxFor(HOST),
      );
      expect(errorCode(result)).toBe("INVALID_BENCH");
    }
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(0);
    expect(H.state.db.admin_audit_log).toHaveLength(0);
  });

  it("refuses a bench smaller than the occupied SUBs and drops nobody", async () => {
    H.state.db.session_lineup_spots.push(
      { session_id: SESSION, team_index: 0, slot_key: "SUB", user_id: SITI_1 },
      { session_id: SESSION, team_index: 0, slot_key: "SUB", user_id: SITI_2 },
    );
    const before = JSON.stringify(H.state.db.session_lineup_spots);
    const preview = await (hostSetLineup as any).handler(
      { ...base, bench_per_team: 1 },
      ctxFor(HOST),
    );
    expect(errorCode(preview)).toBe("SUB_CAP_FULL");
    expect(JSON.stringify(H.state.db.session_lineup_spots)).toBe(before);
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(0);
    expect(H.state.db.admin_audit_log).toHaveLength(0);
  });

  it("a larger bench raises the session's join capacity in the same save", async () => {
    const { preview, confirm } = await previewThenConfirm(
      hostSetLineup,
      { ...base, bench_per_team: 8 },
      HOST,
    );
    // 5 starters + 8 bench, two teams.
    expect(body(preview).summary.capacity_after).toBe(26);
    expect(confirm.isError).toBeFalsy();
    expect(body(confirm)).toMatchObject({ mode: "applied", capacity_after: 26 });
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(8);
    expect(H.state.db.sessions[0].capacity).toBe(26);
  });

  it("the bench is part of the confirmation fingerprint", async () => {
    const first = await (hostSetLineup as any).handler(
      { ...base, bench_per_team: 4 },
      ctxFor(HOST),
    );
    const confirm = await (hostSetLineup as any).handler(
      { ...base, bench_per_team: 5, confirm_token: body(first).confirm_token },
      ctxFor(HOST),
    );
    expect(errorCode(confirm)).toBe("confirm_token_stale");
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(0);
  });

  it("a player who is not the host cannot change the bench", async () => {
    const result = await (hostSetLineup as any).handler(
      { ...base, bench_per_team: 4 },
      ctxFor(PLAYER_A),
    );
    expect(errorCode(result)).toBe("forbidden");
    expect(H.state.db.session_lineup_settings[0].position_limits.SUB).toBe(0);
  });
});

describe("host_set_lineup: the confirmation matrix at the tool boundary", () => {
  const base = { session_id: SESSION, team_count: 3, formation: "1-2-1" };
  const protectedState = () => ({
    settings: JSON.stringify(H.state.db.session_lineup_settings),
    spots: JSON.stringify(H.state.db.session_lineup_spots),
    audit: JSON.stringify(H.state.db.admin_audit_log),
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a call without a token is only a preview: nothing is applied and no audit row is written", async () => {
    const before = protectedState();
    const result = await (hostSetLineup as any).handler(base, ctxFor(HOST));
    expect(body(result).mode).toBe("preview");
    expect(protectedState()).toEqual(before);
  });

  it("a token minted for another actor is invalid and changes nothing", async () => {
    const preview = await (hostSetLineup as any).handler(base, ctxFor(HOST));
    const before = protectedState();
    const confirm = await (hostSetLineup as any).handler(
      { ...base, confirm_token: body(preview).confirm_token },
      ctxFor(ADMIN),
    );
    expect(errorCode(confirm)).toBe("confirm_token_invalid");
    expect(protectedState()).toEqual(before);
  });

  it("an expired token is refused and changes nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const preview = await (hostSetLineup as any).handler(base, ctxFor(HOST));
    const before = protectedState();
    vi.setSystemTime(Date.now() + 16 * 60 * 1000);
    const confirm = await (hostSetLineup as any).handler(
      { ...base, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(errorCode(confirm)).toBe("confirm_token_expired");
    expect(protectedState()).toEqual(before);
  });

  it("changed arguments against a previewed token are stale and change nothing", async () => {
    const preview = await (hostSetLineup as any).handler(base, ctxFor(HOST));
    const before = protectedState();
    const confirm = await (hostSetLineup as any).handler(
      { ...base, team_count: 4, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(errorCode(confirm)).toBe("confirm_token_stale");
    expect(protectedState()).toEqual(before);
  });

  it("a token replayed after the lineup moved is stale and leaves the new spot alone", async () => {
    const preview = await (hostSetLineup as any).handler(base, ctxFor(HOST));
    H.state.db.session_lineup_spots.push({
      session_id: SESSION,
      team_index: 2,
      slot_key: "GK",
      user_id: SITI_1,
    });
    const confirm = await (hostSetLineup as any).handler(
      { ...base, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(errorCode(confirm)).toBe("confirm_token_stale");
    expect(H.state.db.session_lineup_spots.find((s) => s.user_id === SITI_1)).toMatchObject({
      team_index: 2,
      slot_key: "GK",
    });
    expect(H.state.db.session_lineup_settings[0].team_count).toBe(2);
  });

  it("a signed-out caller is refused before any preview or write", async () => {
    const before = protectedState();
    const result = await (hostSetLineup as any).handler(base, ctxFor(null));
    expect(errorCode(result)).toBe("unauthenticated");
    expect(protectedState()).toEqual(before);
  });
});

describe("host_move_player: exact name inside this session, preview, confirm, audit", () => {
  it("preview names the player and the target, and moves nobody", async () => {
    const result = await (hostMovePlayer as any).handler(
      { session_id: SESSION, player_name: "Ahmad", team_index: 1, slot: "ALA" },
      ctxFor(HOST),
    );
    expect(body(result).mode).toBe("preview");
    expect(body(result).player).toBe("Ahmad");
    expect(body(result).from).toEqual({ team_index: 0, slot: "FIXO" });
    expect(H.state.db.session_lineup_spots.find((s) => s.user_id === PLAYER_A).slot_key).toBe(
      "FIXO",
    );
  });

  it("confirm moves the player and writes the host-move audit row", async () => {
    const { confirm } = await previewThenConfirm(
      hostMovePlayer,
      { session_id: SESSION, player_name: "Ahmad", team_index: 1, slot: "ALA" },
      HOST,
    );
    expect(body(confirm).mode).toBe("applied");
    const moved = H.state.db.session_lineup_spots.find((s) => s.user_id === PLAYER_A);
    expect(moved).toMatchObject({ team_index: 1, slot_key: "ALA" });
    expect(H.state.db.admin_audit_log.map((r) => r.action)).toContain("lineup.spot.host_move");
  });

  it("a reused token is refused by the single-use ledger", async () => {
    const args = { session_id: SESSION, player_name: "Ahmad", team_index: 1, slot: "ALA" };
    const preview = await (hostMovePlayer as any).handler(args, ctxFor(HOST));
    const snapshot = JSON.stringify(H.state.db);
    const first = await (hostMovePlayer as any).handler(
      { ...args, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(body(first).mode).toBe("applied");
    const again = await replayAgainstRestoredState(
      hostMovePlayer,
      { ...args, confirm_token: body(preview).confirm_token },
      HOST,
      snapshot,
    );
    expect(errorCode(again)).toBe("confirm_token_used");
  });

  it("an ambiguous name returns candidate display names only and moves nobody", async () => {
    const result = await (hostMovePlayer as any).handler(
      { session_id: SESSION, player_name: "Siti", team_index: 0, slot: "GK" },
      ctxFor(HOST),
    );
    expect(body(result).mode).toBe("ambiguous");
    expect(body(result).candidates).toEqual(["Siti", "siti"]);
    expect(allText(result)).not.toContain(SITI_1);
    expect(allText(result)).not.toContain(SITI_2);
    expect(H.state.db.session_lineup_spots).toHaveLength(2);
  });

  it("a name with no match is refused", async () => {
    const result = await (hostMovePlayer as any).handler(
      { session_id: SESSION, player_name: "Nobody", team_index: 0, slot: "GK" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("player_not_found");
  });

  it("a user_id from another session's roster is refused", async () => {
    const result = await (hostMovePlayer as any).handler(
      { session_id: SESSION, user_id: STRANGER, team_index: 0, slot: "GK" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("player_not_found");
  });

  it("a non-host is refused for every move", async () => {
    const result = await (hostMovePlayer as any).handler(
      { session_id: SESSION, player_name: "Ahmad", team_index: 1, slot: "ALA" },
      ctxFor(PLAYER_A),
    );
    expect(errorCode(result)).toBe("forbidden");
    expect(H.state.db.session_lineup_spots.find((s) => s.user_id === PLAYER_A).slot_key).toBe(
      "FIXO",
    );
  });

  it("an admin may move a player on another host's session", async () => {
    const { confirm } = await previewThenConfirm(
      hostMovePlayer,
      { session_id: SESSION, user_id: PLAYER_B, team_index: 0, slot: "ALA" },
      ADMIN,
    );
    expect(body(confirm).mode).toBe("applied");
  });
});

describe("host_set_whatsapp_group: the link is private and never echoed", () => {
  it("preview never echoes the link; confirm saves it; the audit has no link", async () => {
    const preview = await (hostSetWhatsappGroup as any).handler(
      { session_id: SESSION, url: WHATSAPP },
      ctxFor(HOST),
    );
    expect(body(preview).mode).toBe("preview");
    expect(JSON.stringify(preview)).not.toContain("ABCDEFGHIJK12345");
    const confirm = await (hostSetWhatsappGroup as any).handler(
      { session_id: SESSION, url: WHATSAPP, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(body(confirm)).toMatchObject({ mode: "applied", saved: true });
    expect(H.state.db.session_private_links[0].whatsapp_group_url).toBe(WHATSAPP);
    expect(JSON.stringify(H.state.db.admin_audit_log)).not.toContain("ABCDEFGHIJK12345");
    expect(JSON.stringify(H.state.db.admin_audit_log)).toContain("lineup.whatsapp_link.set");
  });

  it("a link that is not a WhatsApp invite is refused before any write", async () => {
    const result = await (hostSetWhatsappGroup as any).handler(
      { session_id: SESSION, url: "https://example.com/x" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("INVALID_LINK");
    expect(H.state.db.session_private_links).toHaveLength(0);
  });

  it("a reused token is refused by the single-use ledger", async () => {
    const preview = await (hostSetWhatsappGroup as any).handler(
      { session_id: SESSION, url: WHATSAPP },
      ctxFor(HOST),
    );
    const args = { session_id: SESSION, url: WHATSAPP, confirm_token: body(preview).confirm_token };
    const snapshot = JSON.stringify(H.state.db);
    await (hostSetWhatsappGroup as any).handler(args, ctxFor(HOST));
    const again = await replayAgainstRestoredState(hostSetWhatsappGroup, args, HOST, snapshot);
    expect(errorCode(again)).toBe("confirm_token_used");
  });

  it("a non-host is refused", async () => {
    const result = await (hostSetWhatsappGroup as any).handler(
      { session_id: SESSION, url: WHATSAPP },
      ctxFor(PLAYER_A),
    );
    expect(errorCode(result)).toBe("forbidden");
  });
});

describe("pick_my_lineup_spot: a player takes a free spot after a preview", () => {
  it("a joined player takes a free spot and the claim is audited", async () => {
    const { confirm } = await previewThenConfirm(
      pickMyLineupSpot,
      { session_id: SESSION, team_index: 0, slot: "GK" },
      SITI_1,
    );
    expect(body(confirm)).toMatchObject({ mode: "applied", team_index: 0, slot: "GK" });
    expect(H.state.db.session_lineup_spots.find((s) => s.user_id === SITI_1)).toMatchObject({
      slot_key: "GK",
    });
    expect(H.state.db.admin_audit_log.map((r) => r.action)).toContain("lineup.spot.claim");
  });

  it("a taken spot is refused before a preview", async () => {
    const result = await (pickMyLineupSpot as any).handler(
      { session_id: SESSION, team_index: 0, slot: "FIXO" },
      ctxFor(SITI_1),
    );
    expect(errorCode(result)).toBe("SLOT_TAKEN");
  });

  it("a signed-out caller is refused", async () => {
    const result = await (pickMyLineupSpot as any).handler(
      { session_id: SESSION, team_index: 0, slot: "GK" },
      ctxFor(null),
    );
    expect(errorCode(result)).toBe("unauthenticated");
  });

  it("a player who has not joined is refused at confirm and no spot is written", async () => {
    const args = { session_id: SESSION, team_index: 0, slot: "GK" };
    const preview = await (pickMyLineupSpot as any).handler(args, ctxFor(STRANGER));
    const confirm = await (pickMyLineupSpot as any).handler(
      { ...args, confirm_token: body(preview).confirm_token },
      ctxFor(STRANGER),
    );
    expect(errorCode(confirm)).toBe("NOT_PARTICIPANT");
    expect(H.state.db.session_lineup_spots).toHaveLength(2);
  });

  it("a reused token is refused by the single-use ledger", async () => {
    const args = { session_id: SESSION, team_index: 0, slot: "GK" };
    const preview = await (pickMyLineupSpot as any).handler(args, ctxFor(SITI_1));
    const snapshot = JSON.stringify(H.state.db);
    const first = await (pickMyLineupSpot as any).handler(
      { ...args, confirm_token: body(preview).confirm_token },
      ctxFor(SITI_1),
    );
    expect(body(first).mode).toBe("applied");
    const again = await replayAgainstRestoredState(
      pickMyLineupSpot,
      { ...args, confirm_token: body(preview).confirm_token },
      SITI_1,
      snapshot,
    );
    expect(errorCode(again)).toBe("confirm_token_used");
  });
});

describe("reads: host_get_lineup and get_session_lineup", () => {
  it("the host sees user ids, open slots per team and counts", async () => {
    const result = await (hostGetLineup as any).handler({ session_id: SESSION }, ctxFor(HOST));
    expect(result.isError).not.toBe(true);
    const data = body(result);
    expect(data.team_count).toBe(2);
    expect(data.formation).toBe("1-2-1");
    const team0 = data.teams.find((t: any) => t.index === 0);
    expect(team0.spots[0]).toMatchObject({ user_id: PLAYER_A, slot: "FIXO", player: "Ahmad" });
    expect(team0.open_slots).toEqual(["GK", "ALA", "ALA2", "PIVO"]);
    expect(data.counts.starters_needed).toBe(10);
  });

  it("a non-host cannot read the host lineup", async () => {
    expect(
      errorCode(await (hostGetLineup as any).handler({ session_id: SESSION }, ctxFor(PLAYER_A))),
    ).toBe("forbidden");
  });

  it("a signed-in player sees names and their own spot but never user ids or personal data", async () => {
    const result = await (getSessionLineup as any).handler(
      { session_id: SESSION },
      ctxFor(PLAYER_A),
    );
    const data = body(result);
    expect(data.my_spot).toEqual({ teamIndex: 0, slot: "FIXO" });
    expect(data.spots.map((s: any) => s.player)).toEqual(
      expect.arrayContaining(["Ahmad", "Badrul"]),
    );
    // Payment tick: the viewer's own spot only. Another player's payment state is not shared.
    expect(data.spots.find((s: any) => s.player === "Ahmad").tick).toBe("Confirmed");
    expect(data.spots.find((s: any) => s.player === "Badrul").tick).toBeNull();
    const text = allText(result);
    expect(text).not.toContain(PLAYER_B);
    expect(text).not.toContain("user_id");
    for (const pattern of NO_PERSONAL_DATA) expect(text).not.toMatch(pattern);
  });

  it("an anonymous caller is refused", async () => {
    expect(
      errorCode(await (getSessionLineup as any).handler({ session_id: SESSION }, ctxFor(null))),
    ).toBe("unauthenticated");
  });
});

describe("host_session_options: the lineup choices come from formations.ts", () => {
  it("lists the futsal and football formations and the 2-4 team counts", async () => {
    const result = await (hostSessionOptions as any).handler({}, ctxFor(HOST));
    const lineup = body(result).lineup;
    expect(lineup.team_counts.map((t: any) => t.value)).toEqual([2, 3, 4]);
    expect(lineup.default_team_count).toBe(2);
    const futsal = lineup.by_format.find((f: any) => f.sport === "Futsal" && f.format === "5v5");
    expect(futsal).toMatchObject({ default_formation: "1-2-1", formations: ["1-2-1"] });
    expect(futsal.formations).toEqual(formationsFor("Futsal", "5v5").map((f) => f.name));
    const football = lineup.by_format.find(
      (f: any) => f.sport === "Football" && f.format === "11v11",
    );
    expect(football.formations).toEqual(["4-3-3", "4-4-2", "3-5-2"]);
  });
});

describe("host_create_session: lineup fields are accepted, defaults apply, and they are returned", () => {
  const base = {
    title: "Futsal Night Test",
    sport: "Futsal",
    start_at: "2099-01-01T19:00",
    end_at: "2099-01-01T21:00",
    venue_name: "Court One",
    venue_address: "Kuala Lumpur",
    lat: 3.1,
    lng: 101.6,
    venue_confirmed: true,
    venue_type: "indoor",
    capacity: 10,
    host_plays: true,
    host_team_index: 0,
    host_slot_key: "GK",
    fee_mode: "free",
    play_format: "5v5",
    game_template: "casual",
    gender: "mixed",
    min_skill: "any",
    visibility: "public",
  } as const;

  function mockCreate() {
    H.state.createSessionCore.mockImplementation(
      async (_sb: unknown, userId: string, payload: any) => {
        const id = "44444444-4444-4444-8444-444444444444";
        H.state.db.sessions.push({
          id,
          host_id: userId,
          sport_id: FUTSAL,
          play_format: payload.play_format,
          capacity: payload.capacity,
          fee_cents: payload.fee_cents,
          access: "open",
          visibility: "public",
          slug: "new-futsal",
        });
        H.state.db.session_participants.push({ session_id: id, user_id: userId, status: "joined" });
        return {
          id,
          slug: "new-futsal",
          start_at: payload.start_at,
          end_at: payload.end_at,
          payment_qr_url: payload.payment_qr_url ?? null,
          payment_qr_verified: payload.payment_qr_verified === true,
        };
      },
    );
  }

  it("never creates an unassigned host: asks team and position before preview", async () => {
    const { host_team_index, host_slot_key, ...withoutSelection } = base;
    const result = await (hostCreateSession as any).handler(withoutSelection, ctxFor(HOST));
    expect(body(result).status).toBe("needs_input");
    expect(body(result).questions.map((q: any) => q.field)).toEqual(["host_team_index", "host_slot_key"]);
    expect(body(result).questions[1].choices).toEqual(expect.arrayContaining([expect.objectContaining({ value: "GK" }), expect.objectContaining({ value: "SUB" })]));
    expect(H.state.createSessionCore).not.toHaveBeenCalled();
  });

  it("refuses an invalid team or position without creating a session", async () => {
    const badTeam = await (hostCreateSession as any).handler({ ...base, host_team_index: 2 }, ctxFor(HOST));
    expect(errorCode(badTeam)).toBe("HOST_TEAM_OUT_OF_RANGE");
    const badSlot = await (hostCreateSession as any).handler({ ...base, host_slot_key: "NOPE" }, ctxFor(HOST));
    expect(errorCode(badSlot)).toBe("HOST_SLOT_UNKNOWN");
    expect(H.state.createSessionCore).not.toHaveBeenCalled();
  });

  it("a preview states the default lineup and creates nothing", async () => {
    const result = await (hostCreateSession as any).handler(base, ctxFor(HOST));
    expect(body(result).status).toBe("ready_to_confirm");
    expect(body(result).summary.lineup).toBe("Lineup on · 2 teams · 1-2-1");
    expect(H.state.createSessionCore).not.toHaveBeenCalled();
  });

  it("uses one lineup-derived capacity for preview, split fee, confirmation, and created roster", async () => {
    mockCreate();
    const answers = {
      ...base,
      fee_mode: "split",
      fee_myr: 30,
      payment_qr_url: "https://example.test/storage/v1/object/sign/manual-payments/futsal.png",
      lineup_team_count: 3,
      lineup_formation: "1-2-1",
    };

    const preview = await (hostCreateSession as any).handler(answers, ctxFor(HOST));
    expect(body(preview).summary.players).toBe("15 total including you · 14 open spots");
    expect(body(preview).summary.price).toContain("RM 2.00 per player (RM 30 split 15 ways)");
    expect(body(preview).summary.capacity_adjustment).toBe(
      "The selected lineup requires 15 total places (you requested 10).",
    );

    const changedAnswer = await (hostCreateSession as any).handler(
      { ...answers, capacity: 11, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(errorCode(changedAnswer)).toBe("confirm_token_stale");
    expect(H.state.createSessionCore).not.toHaveBeenCalled();

    const confirm = await (hostCreateSession as any).handler(
      { ...answers, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    const created = body(confirm);
    const createPayload = H.state.createSessionCore.mock.calls[0][2] as Record<string, unknown>;
    const stored = H.state.db.sessions.find((session) => session.id === created.session_id);

    expect(created.status).toBe("created");
    expect(createPayload).toMatchObject({ capacity: 15, fee_cents: 200 });
    expect(stored).toMatchObject({ capacity: 15, fee_cents: 200 });
    expect(created.roster).toBe("1 / 15");
    expect(created.host_position).toEqual({ status: "saved", team_index: 0, slot: "GK" });
    expect(H.state.db.session_lineup_spots.find((spot) => spot.session_id === created.session_id && spot.user_id === HOST)).toMatchObject({ team_index: 0, slot_key: "GK" });
  });

  it("confirm with lineup fields saves the lineup and the WhatsApp link, and returns them", async () => {
    mockCreate();
    const answers = {
      ...base,
      lineup_team_count: 3,
      lineup_formation: "1-2-1",
      lineup_team_names: ["Green", "Gold", "White"],
      whatsapp_group_url: WHATSAPP,
    };
    const preview = await (hostCreateSession as any).handler(answers, ctxFor(HOST));
    const confirm = await (hostCreateSession as any).handler(
      { ...answers, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    const created = body(confirm);
    expect(created.status).toBe("created");
    expect(created.lineup).toEqual({
      status: "saved",
      team_count: 3,
      formation: "1-2-1",
      team_names: ["Green", "Gold", "White"],
      whatsapp: "saved",
      message: null,
    });
    const settings = H.state.db.session_lineup_settings.find(
      (s) => s.session_id === created.session_id,
    );
    expect(settings).toMatchObject({ team_count: 3, formation: "1-2-1", enabled: true });
    expect(
      H.state.db.session_private_links.find((l) => l.session_id === created.session_id)
        ?.whatsapp_group_url,
    ).toBe(WHATSAPP);
    expect(JSON.stringify(created)).not.toContain("ABCDEFGHIJK12345");
  });

  it("reports a partially created session, not false success or a second session, when the host position was taken", async () => {
    mockCreate();
    // Another player already owns GK in the just-created session at the moment
    // the claim runs. The database must refuse the racing second claimant.
    H.state.db.session_lineup_spots.push({
      session_id: "44444444-4444-4444-8444-444444444444",
      user_id: PLAYER_A, team_index: 0, slot_key: "GK",
    });
    const preview = await (hostCreateSession as any).handler(base, ctxFor(HOST));
    const result = await (hostCreateSession as any).handler(
      { ...base, confirm_token: body(preview).confirm_token }, ctxFor(HOST),
    );
    expect(body(result).status).toBe("created_needs_host_position");
    expect(body(result).host_position.status).toBe("failed");
    expect(H.state.createSessionCore).toHaveBeenCalledTimes(1);
    expect(H.state.db.session_lineup_spots.find((s) => s.user_id === PLAYER_A && s.slot_key === "GK")).toBeTruthy();
  });

  it("lineup false turns the lineup off for the new session", async () => {
    mockCreate();
    const answers = { ...base, lineup: false };
    const preview = await (hostCreateSession as any).handler(answers, ctxFor(HOST));
    const confirm = await (hostCreateSession as any).handler(
      { ...answers, confirm_token: body(preview).confirm_token },
      ctxFor(HOST),
    );
    expect(body(confirm).lineup.status).toBe("off");
    const created = body(confirm);
    expect(
      H.state.db.session_lineup_settings.find((s) => s.session_id === created.session_id),
    ).toBeUndefined();
  });

  it("an unknown formation is refused before any session is created", async () => {
    mockCreate();
    const result = await (hostCreateSession as any).handler(
      { ...base, lineup_formation: "4-3-3" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("INVALID_FORMATION");
    expect(H.state.createSessionCore).not.toHaveBeenCalled();
  });

  it("more team names than teams is refused before any session is created", async () => {
    mockCreate();
    const result = await (hostCreateSession as any).handler(
      { ...base, lineup_team_count: 2, lineup_team_names: ["A", "B", "C"] },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("INVALID_TEAMS");
    expect(H.state.createSessionCore).not.toHaveBeenCalled();
  });
});
