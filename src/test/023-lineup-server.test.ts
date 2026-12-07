/**
 * 023 T12 — lineup server path (FR-008, FR-009, FR-013, FR-014, FR-016, FR-017).
 *
 * Behaviour test with a mocked Supabase surface. The real lineup.server functions run against a fake
 * client that records every RPC call, so the tests can prove that a non-host is refused BEFORE any
 * write RPC runs. The audit writer, the notify helper and the service-role client are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SESSION = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const PLAYER_A = "33333333-3333-4333-8333-333333333333";
const PLAYER_B = "44444444-4444-4444-8444-444444444444";
const OUTSIDER = "55555555-5555-4555-8555-555555555555";
const SPORT = "66666666-6666-4666-8666-666666666666";
const FUTSAL = "77777777-7777-4777-8777-777777777777";
const WA_URL = "https://chat.whatsapp.com/ABCDEFGHIJK12";

const h = vi.hoisted(() => ({
  audits: [] as Array<{
    actorUserId: string;
    action: string;
    targetTable: string;
    targetId?: string | null;
    after?: unknown;
    metadata?: Record<string, unknown>;
  }>,
  notified: [] as Array<{ userIds: string[]; category: string }>,
  adminRpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  adminRpcResult: { data: null as unknown, error: null as null | { message: string } },
}));

vi.mock("@/lib/admin-audit.server", () => ({
  writeAdminAudit: async (entry: (typeof h.audits)[number]) => {
    h.audits.push(entry);
  },
}));

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: async (args: { userIds: string[]; category: string }) => {
    h.notified.push({ userIds: args.userIds, category: args.category });
    return { ok: true };
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.adminRpcCalls.push({ name, args });
      return h.adminRpcResult;
    },
  },
}));

import {
  releaseSpot,
  claimSpot,
  getPrivateLinks,
  hostMoveSpot,
  joinAndClaimSpot,
  loadPublicSessionLineup,
  loadSessionLineup,
  saveLineupSettings,
  setWhatsappLink,
} from "@/lib/lineup/lineup.server";

type Row = Record<string, unknown>;
type RpcOutcome = { data: unknown; error: { message: string } | null };

/** A minimal chainable query builder over in-memory rows, plus a recording rpc(). */
function makeDb(opts: {
  tables: Record<string, Row[]>;
  user?: string | null;
  rpc?: (name: string, args: Record<string, unknown>) => RpcOutcome;
}) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let single = false;
      const q: any = {
        select() {
          return q;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return q;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return q;
        },
        maybeSingle() {
          single = true;
          return q;
        },
        then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
          const rows = (opts.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          const out = single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
          return Promise.resolve(out).then(resolve, reject);
        },
      };
      return q;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (name === "has_role") return { data: false, error: null };
      return opts.rpc ? opts.rpc(name, args) : { data: null, error: null };
    },
    auth: {
      getUser: async () => ({ data: { user: opts.user ? { id: opts.user } : null }, error: null }),
    },
  };
  return { client, rpcCalls };
}

function baseTables(
  over: {
    visibility?: string;
    access?: string;
    fee?: number;
    capacity?: number;
    sportId?: string;
    playFormat?: string;
    settingsEnabled?: boolean | "missing";
  } = {},
): Record<string, Row[]> {
  const settings =
    over.settingsEnabled === "missing"
      ? []
      : [
          {
            session_id: SESSION,
            enabled: over.settingsEnabled ?? true,
            team_count: 2,
            formation: "4-3-3",
            position_limits: {
              GK: 1,
              LB: 1,
              CB: 1,
              CB2: 1,
              RB: 1,
              CM: 1,
              CM2: 1,
              CM3: 1,
              LW: 1,
              ST: 1,
              RW: 1,
              SUB: 0,
            },
            teams: [
              { index: 0, name: "Team Green", color: "green" },
              { index: 1, name: "Team Gold", color: "gold" },
            ],
          },
        ];
  return {
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        visibility: over.visibility ?? "public",
        access: over.access ?? "open",
        fee_cents: over.fee ?? 3000,
        capacity: over.capacity ?? 22,
        play_format: over.playFormat ?? "11v11",
        sport_id: over.sportId ?? SPORT,
      },
    ],
    sports: [
      { id: SPORT, name: "Football" },
      { id: FUTSAL, name: "Futsal" },
    ],
    session_lineup_settings: settings,
    session_lineup_spots: [
      { session_id: SESSION, user_id: PLAYER_A, team_index: 0, slot_key: "GK" },
      { session_id: SESSION, user_id: PLAYER_B, team_index: 1, slot_key: "CB" },
    ],
    profiles: [
      { id: PLAYER_A, display_name: "Amir", phone: "+60123456789", email: "amir@example.com" },
      { id: PLAYER_B, display_name: "Bilal", phone: "+60198765432", email: "bilal@example.com" },
    ],
    session_participants: [
      { session_id: SESSION, user_id: PLAYER_A, status: "joined" },
      { session_id: SESSION, user_id: PLAYER_B, status: "joined" },
    ],
    participant_payments: [
      {
        session_id: SESSION,
        user_id: PLAYER_A,
        status: "approved",
        receipt_path: null,
        receipt_url: null,
        receipt_ocr_status: "idle",
        receipt_flags: null,
        manual_review_status: "none",
        created_at: "2026-10-20T00:00:00Z",
      },
    ],
  };
}

const SETTINGS_INPUT = { sessionId: SESSION, teamCount: 2, formation: "4-3-3" };

beforeEach(() => {
  h.audits.length = 0;
  h.notified.length = 0;
  h.adminRpcCalls.length = 0;
  h.adminRpcResult = { data: null, error: null };
});

describe("loadSessionLineup: view mapping, ticks and no personal data", () => {
  it("maps spots with the real payment tick, the viewer's own spot and no phone or email", async () => {
    const { client } = makeDb({ tables: baseTables(), user: PLAYER_A });
    const view = await loadSessionLineup(client, SESSION, PLAYER_A);

    expect(view).not.toBeNull();
    expect(view).toMatchObject({
      sessionId: SESSION,
      enabled: true,
      teamCount: 2,
      formation: "4-3-3",
      sport: "Football",
      format: "11v11",
      canEdit: false,
      mySpot: { teamIndex: 0, slot: "GK" },
    });
    expect(view?.teams).toEqual([
      { index: 0, name: "Team Green", color: "green" },
      { index: 1, name: "Team Gold", color: "gold" },
    ]);
    expect(view?.spots).toEqual(
      expect.arrayContaining([
        {
          teamIndex: 0,
          slot: "GK",
          userId: PLAYER_A,
          displayName: "Amir",
          tick: { symbol: "✅", label: "Paid" },
        },
        {
          teamIndex: 1,
          slot: "CB",
          userId: PLAYER_B,
          displayName: "Bilal",
          tick: { symbol: "⏳", label: "Awaiting payment" },
        },
      ]),
    );
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("+60");
    expect(serialized).not.toContain("@example.com");
    expect(serialized).not.toMatch(/phone|email/);
  });

  it("only ever returns the fixed team colour keys, falling back to the index default", async () => {
    const tables = baseTables();
    tables.session_lineup_settings[0].teams = [
      { index: 0, name: "Team Green", color: "#ff00ff" },
      { index: 1, name: "Team Gold", color: "gold" },
    ];
    const { client } = makeDb({ tables, user: PLAYER_A });
    const view = await loadSessionLineup(client, SESSION, PLAYER_A);
    expect(view?.teams.map((team) => team.color)).toEqual(["green", "gold"]);
  });

  it("returns enabled:false and no spots when there is no settings row", async () => {
    const { client } = makeDb({
      tables: baseTables({ settingsEnabled: "missing" }),
      user: PLAYER_A,
    });
    const view = await loadSessionLineup(client, SESSION, PLAYER_A);
    expect(view).toMatchObject({ sessionId: SESSION, enabled: false, spots: [], mySpot: null });
  });

  it("returns enabled:false when the host has switched the lineup off", async () => {
    const { client } = makeDb({ tables: baseTables({ settingsEnabled: false }), user: PLAYER_A });
    const view = await loadSessionLineup(client, SESSION, PLAYER_A);
    expect(view).toMatchObject({ enabled: false, spots: [] });
  });

  it("returns null when the session cannot be read", async () => {
    const { client } = makeDb({ tables: { ...baseTables(), sessions: [] }, user: PLAYER_A });
    expect(await loadSessionLineup(client, SESSION, PLAYER_A)).toBeNull();
  });

  it("marks canEdit for the host", async () => {
    const { client } = makeDb({ tables: baseTables(), user: HOST });
    const view = await loadSessionLineup(client, SESSION, HOST);
    expect(view?.canEdit).toBe(true);
  });
});

describe("loadSessionLineup: unplaced players (host places a joined player with no spot)", () => {
  it("lists joined spotless players for the host, with name and tick and no phone or email", async () => {
    const tables = baseTables();
    tables.session_participants.push({ session_id: SESSION, user_id: OUTSIDER, status: "joined" });
    tables.profiles.push({
      id: OUTSIDER,
      display_name: "Chandran",
      phone: "+60111111111",
      email: "chandran@example.com",
    });
    const { client } = makeDb({ tables, user: HOST });
    const view = await loadSessionLineup(client, SESSION, HOST);

    expect(view?.canEdit).toBe(true);
    expect(view?.unplacedPlayers).toHaveLength(1);
    expect(view?.unplacedPlayers?.[0]).toMatchObject({ userId: OUTSIDER, displayName: "Chandran" });
    expect(JSON.stringify(view?.unplacedPlayers)).not.toContain("60111111111");
    expect(JSON.stringify(view?.unplacedPlayers)).not.toContain("chandran@example.com");
  });

  it("never sends the unplaced list to a member who cannot edit", async () => {
    const tables = baseTables();
    tables.session_participants.push({ session_id: SESSION, user_id: OUTSIDER, status: "joined" });
    const { client } = makeDb({ tables, user: PLAYER_A });
    const view = await loadSessionLineup(client, SESSION, PLAYER_A);

    expect(view?.canEdit).toBe(false);
    expect(view?.unplacedPlayers).toBeUndefined();
  });

  it("omits a player whose payment was rejected - the RPC would refuse the placement", async () => {
    const tables = baseTables();
    tables.session_participants.push({ session_id: SESSION, user_id: OUTSIDER, status: "joined" });
    tables.participant_payments.push({
      session_id: SESSION,
      user_id: OUTSIDER,
      status: "rejected",
    });
    const { client } = makeDb({ tables, user: HOST });
    const view = await loadSessionLineup(client, SESSION, HOST);

    expect(view?.unplacedPlayers).toEqual([]);
  });

  it("reports an empty list when every active player already holds a spot", async () => {
    const { client } = makeDb({ tables: baseTables(), user: HOST });
    const view = await loadSessionLineup(client, SESSION, HOST);

    expect(view?.unplacedPlayers).toEqual([]);
  });

  it("ignores left and removed participants", async () => {
    const tables = baseTables();
    tables.session_participants.push({ session_id: SESSION, user_id: OUTSIDER, status: "left" });
    const { client } = makeDb({ tables, user: HOST });
    const view = await loadSessionLineup(client, SESSION, HOST);

    expect(view?.unplacedPlayers).toEqual([]);
  });
});

describe("claim and join-and-claim: real RPC codes become short human messages", () => {
  it("maps SLOT_TAKEN to 'Just taken — pick another' with no raw Postgres text", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: PLAYER_B,
      rpc: () => ({ data: null, error: { message: "SLOT_TAKEN" } }),
    });
    const result = await claimSpot(client, { sessionId: SESSION, teamIndex: 0, slot: "GK" });
    expect(result).toEqual({ ok: false, code: "SLOT_TAKEN", message: "Just taken — pick another" });
  });

  it.each(["PHONE_REQUIRED", "CATEGORY_RESTRICTED", "SESSION_LOCKED"])(
    "passes the join refusal %s through by code so the page can open its own sheet",
    async (code) => {
      const { client } = makeDb({
        tables: baseTables(),
        user: OUTSIDER,
        rpc: () => ({ data: null, error: { message: `P0001: ${code}` } }),
      });
      const result = await joinAndClaimSpot(client, {
        sessionId: SESSION,
        teamIndex: 1,
        slot: "ST",
      });
      expect(result).toMatchObject({ ok: false, code });
      if (!result.ok) expect(result.message).not.toContain("P0001");
    },
  );

  it("maps NO_FREE_SPOT from join-and-claim to a plain message", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: OUTSIDER,
      rpc: () => ({ data: null, error: { message: "NO_FREE_SPOT" } }),
    });
    const result = await joinAndClaimSpot(client, { sessionId: SESSION, teamIndex: 1, slot: "ST" });
    expect(result).toMatchObject({ ok: false, code: "NO_FREE_SPOT" });
    if (!result.ok) expect(result.message).not.toMatch(/NO_FREE_SPOT/);
  });

  it("never echoes an unknown raw database message to the user", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: PLAYER_B,
      rpc: () => ({
        data: null,
        error: {
          message: 'duplicate key value violates unique constraint "session_lineup_spots_slot_key"',
        },
      }),
    });
    const result = await claimSpot(client, { sessionId: SESSION, teamIndex: 0, slot: "ST" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("UNKNOWN");
      expect(result.message).not.toMatch(/constraint|duplicate|session_lineup/);
    }
  });

  it("passes the real RPC argument names through for a successful claim", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables(),
      user: PLAYER_B,
      rpc: () => ({ data: { team_index: 1, slot_key: "ST" }, error: null }),
    });
    const result = await claimSpot(client, { sessionId: SESSION, teamIndex: 1, slot: "ST" });
    expect(result).toEqual({ ok: true, teamIndex: 1, slot: "ST" });
    expect(rpcCalls[0]).toEqual({
      name: "claim_lineup_spot",
      args: { p_session_id: SESSION, p_team_index: 1, p_slot_key: "ST" },
    });
  });
});

describe("host-only actions: refused before any write RPC", () => {
  it("refuses a non-host settings change and never calls host_set_lineup_settings", async () => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: OUTSIDER });
    const result = await saveLineupSettings(client, OUTSIDER, SETTINGS_INPUT);
    expect(result).toMatchObject({ ok: false, code: "NOT_HOST" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_lineup_settings");
    expect(h.audits).toHaveLength(0);
  });

  it("refuses a non-host move and never calls the service-role host_move_lineup_spot", async () => {
    const { client } = makeDb({ tables: baseTables(), user: OUTSIDER });
    const result = await hostMoveSpot(client, OUTSIDER, {
      sessionId: SESSION,
      userId: PLAYER_A,
      teamIndex: 1,
      slot: "CB",
    });
    expect(result).toMatchObject({ ok: false, code: "NOT_HOST" });
    expect(h.adminRpcCalls).toHaveLength(0);
    expect(h.audits).toHaveLength(0);
  });

  it("refuses a non-host WhatsApp link change before the RPC", async () => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: OUTSIDER });
    const result = await setWhatsappLink(client, { sessionId: SESSION, url: WA_URL });
    expect(result).toMatchObject({ ok: false, code: "NOT_HOST" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_session_whatsapp_link");
  });
});

describe("saveLineupSettings: formation validation and derived limits", () => {
  it("refuses a formation name that the sport and format do not define", async () => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: HOST });
    const result = await saveLineupSettings(client, HOST, {
      ...SETTINGS_INPUT,
      formation: "9-9-9",
    });
    expect(result).toMatchObject({ ok: false, code: "INVALID_FORMATION" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_lineup_settings");
  });

  it("refuses a real football formation on a futsal session", async () => {
    const { client } = makeDb({
      tables: baseTables({ sportId: FUTSAL, playFormat: "5v5" }),
      user: HOST,
    });
    const result = await saveLineupSettings(client, HOST, SETTINGS_INPUT);
    expect(result).toMatchObject({ ok: false, code: "INVALID_FORMATION" });
  });

  it("derives position limits from the formation slots and the capacity SUB cap", async () => {
    h.adminRpcResult = { data: null, error: null };
    const { client, rpcCalls } = makeDb({
      tables: baseTables({ capacity: 30 }),
      user: HOST,
      rpc: (name) =>
        name === "host_set_lineup_settings"
          ? { data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }
          : { data: null, error: null },
    });
    const result = await saveLineupSettings(client, HOST, SETTINGS_INPUT);
    expect(result).toEqual({ ok: true, teamCount: 2, formation: "4-3-3", moved: [], capacity: 30 });

    const call = rpcCalls.find((c) => c.name === "host_set_lineup_settings");
    expect(call).toBeDefined();
    expect(call?.args).toMatchObject({
      p_session_id: SESSION,
      p_enabled: true,
      p_team_count: 2,
      p_formation: "4-3-3",
      p_position_limits: {
        GK: 1,
        LB: 1,
        CB: 1,
        CB2: 1,
        RB: 1,
        CM: 1,
        CM2: 1,
        CM3: 1,
        LW: 1,
        ST: 1,
        RW: 1,
        SUB: 4, // floor(30 / 2) - 11 starters
      },
    });
    expect(call?.args.p_teams).toEqual([
      { index: 0, name: "Team Green", color: "green" },
      { index: 1, name: "Team Gold", color: "gold" },
    ]);
  });

  it("keeps an existing disabled lineup disabled when the host saves other settings", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables({ settingsEnabled: false }),
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    await saveLineupSettings(client, HOST, SETTINGS_INPUT);
    const call = rpcCalls.find((c) => c.name === "host_set_lineup_settings");
    expect(call?.args.p_enabled).toBe(false);
  });

  it("maps TEAM_IN_USE from the RPC to a plain message", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: () => ({ data: null, error: { message: "TEAM_IN_USE" } }),
    });
    const result = await saveLineupSettings(client, HOST, { ...SETTINGS_INPUT, teamCount: 2 });
    expect(result).toMatchObject({ ok: false, code: "TEAM_IN_USE" });
    if (!result.ok) expect(result.message).not.toMatch(/TEAM_IN_USE/);
  });
});

describe("host actions write admin_audit_log", () => {
  it("writes a settings audit row for the host and notifies moved players", async () => {
    const { client } = makeDb({
      tables: baseTables({ capacity: 30 }),
      user: HOST,
      rpc: () => ({
        data: { team_count: 2, formation: "4-3-3", moved: [{ user_id: PLAYER_B, team_index: 1 }] },
        error: null,
      }),
    });
    const result = await saveLineupSettings(client, HOST, SETTINGS_INPUT);
    expect(result).toMatchObject({ ok: true, moved: [{ userId: PLAYER_B, teamIndex: 1 }] });
    expect(h.audits).toEqual([
      expect.objectContaining({
        actorUserId: HOST,
        action: "lineup.settings.update",
        targetTable: "session_lineup_settings",
        targetId: SESSION,
      }),
    ]);
    expect(h.notified).toEqual([{ userIds: [PLAYER_B], category: "sessions" }]);
  });

  it("writes a move audit row for the host and notifies the moved player", async () => {
    h.adminRpcResult = { data: { team_index: 1, slot_key: "CB" }, error: null };
    const { client } = makeDb({ tables: baseTables(), user: HOST });
    const result = await hostMoveSpot(client, HOST, {
      sessionId: SESSION,
      userId: PLAYER_A,
      teamIndex: 1,
      slot: "CB",
    });
    expect(result).toEqual({ ok: true, userId: PLAYER_A, teamIndex: 1, slot: "CB" });
    expect(h.adminRpcCalls[0]).toEqual({
      name: "host_move_lineup_spot",
      args: {
        p_session_id: SESSION,
        p_user_id: PLAYER_A,
        p_team_index: 1,
        p_slot_key: "CB",
        p_actor: HOST,
      },
    });
    expect(h.audits).toEqual([
      expect.objectContaining({
        actorUserId: HOST,
        action: "lineup.spot.host_move",
        targetTable: "session_lineup_spots",
      }),
    ]);
    expect(h.notified).toEqual([{ userIds: [PLAYER_A], category: "sessions" }]);
  });

  it("does not notify or audit when the move RPC refuses", async () => {
    h.adminRpcResult = { data: null, error: { message: "SLOT_TAKEN" } };
    const { client } = makeDb({ tables: baseTables(), user: HOST });
    const result = await hostMoveSpot(client, HOST, {
      sessionId: SESSION,
      userId: PLAYER_A,
      teamIndex: 1,
      slot: "CB",
    });
    expect(result).toMatchObject({
      ok: false,
      code: "SLOT_TAKEN",
      message: "Just taken — pick another",
    });
    expect(h.audits).toHaveLength(0);
    expect(h.notified).toHaveLength(0);
  });

  it("writes a WhatsApp audit row without storing the invite URL", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: () => ({ data: { session_id: SESSION, saved: true }, error: null }),
    });
    const result = await setWhatsappLink(client, { sessionId: SESSION, url: WA_URL });
    expect(result).toEqual({ ok: true, saved: true });
    expect(h.audits).toEqual([
      expect.objectContaining({
        actorUserId: HOST,
        action: "lineup.whatsapp_link.set",
        targetTable: "session_private_links",
      }),
    ]);
    expect(JSON.stringify(h.audits)).not.toContain("ABCDEFGHIJK12");
  });

  it("refuses a malformed WhatsApp link before the RPC", async () => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: HOST });
    const result = await setWhatsappLink(client, {
      sessionId: SESSION,
      url: "https://example.com/x",
    });
    expect(result).toMatchObject({ ok: false, code: "INVALID_LINK" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_session_whatsapp_link");
  });

  it("reads the group link through RLS and returns null when none is saved", async () => {
    const { client } = makeDb({
      tables: { ...baseTables(), session_private_links: [] },
      user: PLAYER_A,
    });
    expect(await getPrivateLinks(client, SESSION)).toEqual({ ok: true, whatsappUrl: null });
  });
});

describe("loadPublicSessionLineup: public sessions show names, private sessions show counts only", () => {
  it("non-host reads public approved ticks through the trusted status client, not its own RLS payments", async () => {
    const participantScoped = baseTables({ visibility: "public" });
    participantScoped.participant_payments = []; // RLS hides other users' receipts from non-hosts
    const privileged = baseTables({ visibility: "public" });
    const { client: viewer } = makeDb({ tables: participantScoped, user: PLAYER_B });
    const { client: trusted } = makeDb({ tables: privileged });
    const view = await loadSessionLineup(viewer, SESSION, PLAYER_B, trusted);
    const approved = view?.spots.find((spot) => spot.userId === PLAYER_A);
    expect(approved?.tick).toEqual({ symbol: "✅", label: "Paid" });
    expect(JSON.stringify(view)).not.toMatch(
      /receipt_path|receipt_url|manual_review|@example|\+60/,
    );
  });

  it("private sessions never use privileged public status access for a member", async () => {
    const participantScoped = baseTables({ visibility: "private" });
    participantScoped.participant_payments = [];
    const privileged = baseTables({ visibility: "private" });
    const { client: viewer } = makeDb({ tables: participantScoped, user: PLAYER_B });
    const { client: trusted } = makeDb({ tables: privileged });
    const view = await loadSessionLineup(viewer, SESSION, PLAYER_B, trusted);
    expect(view?.spots.find((spot) => spot.userId === PLAYER_A)?.tick).toEqual({
      symbol: "⏳",
      label: "Awaiting payment",
    });
  });

  it("paid rejected participant never shows a confirmed tick in the public projection", async () => {
    const tables = baseTables({ visibility: "public" });
    tables.participant_payments[0].status = "rejected";
    const { client } = makeDb({ tables });
    const view = await loadPublicSessionLineup(client, SESSION);
    expect(view?.spots?.find((spot) => spot.displayName === "Amir")?.tick).toBeNull();
  });

  it("free joined player displays a green check publicly without payment records", async () => {
    const tables = baseTables({ visibility: "public", fee: 0 });
    tables.participant_payments = [];
    const { client } = makeDb({ tables });
    const view = await loadPublicSessionLineup(client, SESSION);
    expect(view?.spots?.map((spot) => spot.tick)).toEqual([
      { symbol: "✅", label: "Confirmed" },
      { symbol: "✅", label: "Confirmed" },
    ]);
  });

  it("hides names and user ids for a private session and keeps the per-team counts", async () => {
    const { client } = makeDb({ tables: baseTables({ visibility: "private" }) });
    const view = await loadPublicSessionLineup(client, SESSION);
    expect(view).toMatchObject({
      enabled: true,
      isPublic: false,
      spots: null,
      filledByTeam: [1, 1],
    });
    expect(JSON.stringify(view)).not.toMatch(/Amir|Bilal|user|phone|email/);
  });

  it("shows public names and sanitized commitment ticks, but no user IDs or raw payments", async () => {
    const { client } = makeDb({ tables: baseTables({ visibility: "public" }) });
    const view = await loadPublicSessionLineup(client, SESSION);
    expect(view?.isPublic).toBe(true);
    expect(view?.spots).toEqual(
      expect.arrayContaining([
        { teamIndex: 0, slot: "GK", displayName: "Amir", tick: { symbol: "✅", label: "Paid" } },
        {
          teamIndex: 1,
          slot: "CB",
          displayName: "Bilal",
          tick: { symbol: "⏳", label: "Awaiting payment" },
        },
      ]),
    );
    expect(JSON.stringify(view)).not.toMatch(
      /userId|receipt|manual_review|created_at|\+60|@example/,
    );
  });

  it("does not count a stale spot whose player is no longer active", async () => {
    const tables = baseTables({ visibility: "private" });
    tables.session_participants = [{ session_id: SESSION, user_id: PLAYER_A, status: "joined" }];
    const { client } = makeDb({ tables });
    const view = await loadPublicSessionLineup(client, SESSION);
    expect(view?.filledByTeam).toEqual([1, 0]);
  });

  it("returns enabled:false for a session with no lineup", async () => {
    const { client } = makeDb({ tables: baseTables({ settingsEnabled: "missing" }) });
    const view = await loadPublicSessionLineup(client, SESSION);
    expect(view).toMatchObject({ enabled: false, spots: [] });
  });
});

describe("023 FR-008/FR-011: enabled and team names on saveLineupSettings", () => {
  it("persists enabled:false when the host turns the lineup off", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    const result = await saveLineupSettings(client, HOST, { ...SETTINGS_INPUT, enabled: false });
    expect(result).toMatchObject({ ok: true });
    expect(rpcCalls.find((c) => c.name === "host_set_lineup_settings")?.args.p_enabled).toBe(false);
  });

  it("persists enabled:true when the host turns a disabled lineup back on", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables({ settingsEnabled: false }),
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    await saveLineupSettings(client, HOST, { ...SETTINGS_INPUT, enabled: true });
    expect(rpcCalls.find((c) => c.name === "host_set_lineup_settings")?.args.p_enabled).toBe(true);
  });

  it("trims team names and keeps the fixed colour per index", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    await saveLineupSettings(client, HOST, {
      ...SETTINGS_INPUT,
      teams: [{ name: "  Ahmad FC  " }, { name: "Gold Crew" }],
    });
    expect(rpcCalls.find((c) => c.name === "host_set_lineup_settings")?.args.p_teams).toEqual([
      { index: 0, name: "Ahmad FC", color: "green" },
      { index: 1, name: "Gold Crew", color: "gold" },
    ]);
  });

  it("a blank team name falls back to the default name for that team", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    await saveLineupSettings(client, HOST, {
      ...SETTINGS_INPUT,
      teams: [{ name: "   " }, { name: "Gold Crew" }],
    });
    const teams = rpcCalls.find((c) => c.name === "host_set_lineup_settings")?.args
      .p_teams as Row[];
    expect(teams[0]).toMatchObject({ name: "Team Green" });
    expect(teams[1]).toMatchObject({ name: "Gold Crew" });
  });

  it("accepts a 24-character team name and refuses a 25-character one before any RPC", async () => {
    const ok = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    const accepted = await saveLineupSettings(ok.client, HOST, {
      ...SETTINGS_INPUT,
      teams: [{ name: "A".repeat(24) }, { name: "Gold" }],
    });
    expect(accepted).toMatchObject({ ok: true });

    const tooLong = makeDb({ tables: baseTables(), user: HOST });
    const refused = await saveLineupSettings(tooLong.client, HOST, {
      ...SETTINGS_INPUT,
      teams: [{ name: "A".repeat(25) }, { name: "Gold" }],
    });
    expect(refused).toMatchObject({ ok: false, code: "INVALID_TEAMS" });
    expect(tooLong.rpcCalls.map((c) => c.name)).not.toContain("host_set_lineup_settings");
  });

  it("refuses more team names than teams", async () => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: HOST });
    const result = await saveLineupSettings(client, HOST, {
      ...SETTINGS_INPUT,
      teams: [{ name: "A" }, { name: "B" }, { name: "C" }],
    });
    expect(result).toMatchObject({ ok: false, code: "INVALID_TEAMS" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_lineup_settings");
  });

  it("keeps the saved team names when the host changes only the formation or team count", async () => {
    const tables = baseTables();
    (tables.session_lineup_settings[0] as Row).teams = [
      { index: 0, name: "Ahmad FC", color: "green" },
      { index: 1, name: "Gold Crew", color: "gold" },
    ];
    const { client, rpcCalls } = makeDb({
      tables,
      user: HOST,
      rpc: () => ({ data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }),
    });
    await saveLineupSettings(client, HOST, SETTINGS_INPUT);
    const teams = rpcCalls.find((c) => c.name === "host_set_lineup_settings")?.args
      .p_teams as Row[];
    expect(teams).toEqual([
      { index: 0, name: "Ahmad FC", color: "green" },
      { index: 1, name: "Gold Crew", color: "gold" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// 023 LINEUP-PREMIUM: profile photo and tier on each spot, and the release path.
// ---------------------------------------------------------------------------
describe("023 LINEUP-PREMIUM: avatar and tier on each spot", () => {
  it("member view carries the public photo and tier of each player, never phone or email", async () => {
    const tables = baseTables();
    tables.profiles[0] = {
      ...tables.profiles[0],
      avatar_url: "https://cdn.example.test/amir.jpg",
      display_tier: "elite",
    };
    const { client } = makeDb({ tables, user: PLAYER_A });
    const view = await loadSessionLineup(client, SESSION, PLAYER_A);
    const amir = view?.spots.find((spot) => spot.userId === PLAYER_A);
    expect(amir).toMatchObject({
      displayName: "Amir",
      avatarUrl: "https://cdn.example.test/amir.jpg",
      tier: "elite",
    });
    // Bilal has no photo or tier saved: the fields stay absent, not invented.
    const bilal = view?.spots.find((spot) => spot.userId === PLAYER_B);
    expect(bilal?.avatarUrl).toBeUndefined();
    expect(bilal?.tier).toBeUndefined();
    expect(JSON.stringify(view)).not.toMatch(/\+60|@example\.com/);
  });

  it("public session view carries photo and tier; a private session still has no spots at all", async () => {
    const tables = baseTables({ visibility: "public" });
    tables.profiles[0] = {
      ...tables.profiles[0],
      avatar_url: "https://cdn.example.test/amir.jpg",
      display_tier: "pro",
    };
    const pub = await loadPublicSessionLineup(makeDb({ tables }).client, SESSION);
    expect(pub?.spots).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          displayName: "Amir",
          avatarUrl: "https://cdn.example.test/amir.jpg",
          tier: "pro",
        }),
      ]),
    );
    const priv = await loadPublicSessionLineup(
      makeDb({ tables: baseTables({ visibility: "private" }) }).client,
      SESSION,
    );
    expect(priv?.spots).toBeNull();
    expect(JSON.stringify(priv)).not.toMatch(/avatar|tier|cdn\.example/);
  });
});

describe("023 LINEUP-PREMIUM: releaseSpot removes only the caller's own spot", () => {
  it("calls release_my_lineup_spot with the session and reports released", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const { client } = makeDb({
      tables: baseTables(),
      user: PLAYER_A,
      rpc: (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args });
        return { data: { released: true }, error: null };
      },
    });
    const result = await releaseSpot(client, { sessionId: SESSION });
    expect(result).toEqual({ ok: true, released: true });
    expect(calls).toEqual([{ name: "release_my_lineup_spot", args: { p_session_id: SESSION } }]);
  });

  it("maps SESSION_ENDED to a plain message and never echoes raw database text", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: PLAYER_A,
      rpc: () => ({ data: null, error: { message: "P0001: SESSION_ENDED" } }),
    });
    expect(await releaseSpot(client, { sessionId: SESSION })).toEqual({
      ok: false,
      code: "SESSION_ENDED",
      message: "This session has ended",
    });
  });

  it("the server function is exported, behind sign-in, and calls releaseSpot", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/lineup/lineup.functions.ts"), "utf8");
    const start = source.indexOf("export const releaseMyLineupSpot");
    expect(start).toBeGreaterThan(-1);
    const block = source.slice(start, start + 600);
    expect(block).toContain("requireSupabaseAuth");
    expect(block).toContain("releaseSpot(");
    expect(block).toContain("session_id: uuid");
  });
});
