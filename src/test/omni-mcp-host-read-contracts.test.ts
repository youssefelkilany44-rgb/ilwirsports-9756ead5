// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import share from "@/lib/mcp/tools/host-get-share-links";
import lineup from "@/lib/mcp/tools/host-get-lineup";
import { loadSessionLineup } from "@/lib/lineup/lineup.server";
import {
  hostLineupResult,
  hostLineupSchema,
  hostReadErrorSchema,
  hostShareLinksResult,
  hostShareLinksSchema,
} from "@/lib/mcp/host-read-contracts.server";

const authority = vi.hoisted(() => ({ service: vi.fn(), user: vi.fn(), admin: vi.fn() }));
const effects = vi.hoisted(() => ({ write: vi.fn(), audit: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/mcp/tools/_admin", async (original) => ({
  ...(await original<typeof import("@/lib/mcp/tools/_admin")>()),
  supabaseServiceRole: authority.service,
  supabaseForUser: authority.user,
  requireAdmin: authority.admin,
}));
vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: effects.audit }));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: effects.notify,
  enqueueNotification: effects.notify,
  enqueueMany: effects.notify,
}));
vi.mock("@/lib/attendance/presence", () => ({ getSessionCheckinCodeCore: vi.fn() }));

type Row = Record<string, unknown>;
type QueryResult = { data: unknown; error: unknown; count?: unknown };
type ClientKind = "authority" | "caller";
type Control = { error?: boolean; throws?: boolean; cap?: number; response?: QueryResult };
interface Query extends PromiseLike<QueryResult> {
  select(fields: string, options?: { count?: "exact" }): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  limit(value: number): Query;
  maybeSingle(): Promise<QueryResult>;
  insert(value: unknown): never;
  update(value: unknown): never;
  delete(): never;
}
const SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff1";
const OTHER_SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff2";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const PLAYER_A = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const PLAYER_B = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const PLAYER_C = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
const SPORT = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const PAYMENT_A = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const PAYMENT_B = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
const PRIVATE = "PRIVATE_BACKEND_OR_PAYMENT_DETAIL";
const UUID = /^[0-9a-f-]{36}$/i;
let tables: Record<string, Row[]>;
let controls: Record<string, Control>;
let reads: Array<{ client: ClientKind; table: string; count: boolean; limit: number }>;
let adminRole: unknown;
let adminRoleError: unknown;

function equal(left: unknown, right: unknown): boolean {
  return typeof left === "string" &&
    typeof right === "string" &&
    UUID.test(left) &&
    UUID.test(right)
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}
function query(client: ClientKind, table: string): Query {
  const filters: Array<(row: Row) => boolean> = [];
  let columns: string[] = [];
  let exact = false;
  let maximum = Infinity;
  const execute = (single = false): QueryResult => {
    reads.push({ client, table, count: exact, limit: maximum });
    const control = controls[`${client}:${table}`] ?? {};
    if (control.throws) throw new Error(PRIVATE);
    if (control.error) return { data: null, error: { message: PRIVATE } };
    if (control.response) return control.response;
    const matching = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
    const selected = matching
      .slice(0, Math.min(maximum, control.cap ?? Infinity))
      .map((row) => Object.fromEntries(columns.map((column) => [column, row[column]])));
    return {
      data: single ? (selected[0] ?? null) : selected,
      error: null,
      ...(exact ? { count: matching.length } : {}),
    };
  };
  const write = (...args: unknown[]): never => {
    effects.write(client, table, ...args);
    throw new Error("Unexpected write");
  };
  const builder: Query = {
    select: (fields, options) => (
      (columns = fields.split(",").map((field) => field.trim())),
      (exact = options?.count === "exact"),
      builder
    ),
    eq: (column, value) => (filters.push((row) => equal(row[column], value)), builder),
    in: (column, values) => (
      filters.push((row) => values.some((value) => equal(row[column], value))),
      builder
    ),
    limit: (value) => ((maximum = value), builder),
    maybeSingle: async () => execute(true),
    then: (resolve, reject) =>
      Promise.resolve()
        .then(() => execute())
        .then(resolve, reject),
    insert: write,
    update: write,
    delete: write,
  };
  return builder;
}
function client(kind: ClientKind) {
  return {
    from: vi.fn((table: string) => query(kind, table)),
    rpc: vi.fn(async (name: string, _args: Row) => {
      if (name !== "has_role") {
        effects.write(name);
        throw new Error("Unexpected RPC");
      }
      return { data: adminRole, error: adminRoleError };
    }),
  };
}
const serviceClient = client("authority");
const callerClient = client("caller");
function context(userId = HOST, authenticated = true): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => userId,
    getToken: () => "synthetic-test-token",
  } as unknown as ToolContext;
}
function content(result: unknown): Record<string, unknown> {
  return (result as { structuredContent: Record<string, unknown> }).structuredContent;
}
async function readLineup(ctx = context()) {
  return lineup.handler({ session_id: SESSION }, ctx);
}
function expectUnavailable(result: unknown, code = "read_failed") {
  expect(result).toMatchObject({ isError: true });
  expect(hostReadErrorSchema.parse(content(result).error).code).toBe(code);
  expect(Object.keys(content(result))).toEqual(["error"]);
  expect(JSON.stringify(result)).not.toContain(PRIVATE);
}
function payment(id: string, userId: string, status: string, extra: Row = {}): Row {
  return {
    id,
    session_id: SESSION,
    user_id: userId,
    status,
    created_at: "2026-11-24T00:00:00.000001Z",
    receipt_path: null,
    receipt_url: null,
    receipt_ocr_status: "idle",
    receipt_flags: null,
    manual_review_status: "none",
    reference_id: PRIVATE,
    ...extra,
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  authority.service.mockReturnValue(serviceClient);
  authority.user.mockReturnValue(callerClient);
  authority.admin.mockResolvedValue({
    ok: false,
    code: "forbidden",
    error: "Admin access required.",
  });
  adminRole = false;
  adminRoleError = null;
  controls = {};
  reads = [];
  tables = {
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        title: "Friday Futsal",
        start_at: "2026-12-01T12:00:00Z",
        end_at: null,
        capacity: 14,
        fee_cents: 1500,
        currency: "MYR",
        venue_name: "Arena",
        venue_address: null,
        description: null,
        joins_locked: false,
        status: "scheduled",
        slug: "friday-futsal",
        visibility: "public",
        access: "open",
        play_format: "5v5",
        sport_id: SPORT,
      },
    ],
    sports: [{ id: SPORT, name: "Futsal" }],
    session_lineup_settings: [
      {
        session_id: SESSION,
        enabled: true,
        team_count: 2,
        formation: "1-2-1",
        position_limits: { GK: 1, FIXO: 1, ALA: 1, ALA2: 1, PIVO: 1, SUB: 2 },
        teams: [
          { index: 0, name: "Green", color: "green" },
          { index: 1, name: "Gold", color: "gold" },
        ],
      },
    ],
    session_lineup_spots: [
      { session_id: SESSION, user_id: HOST, team_index: 0, slot_key: "GK" },
      { session_id: SESSION, user_id: PLAYER_A, team_index: 0, slot_key: "SUB" },
      { session_id: SESSION, user_id: PLAYER_B, team_index: 0, slot_key: "SUB" },
      { session_id: SESSION, user_id: PLAYER_C, team_index: 1, slot_key: "GK" },
    ],
    session_participants: [HOST, PLAYER_A, PLAYER_B, PLAYER_C].map((user_id) => ({
      session_id: SESSION,
      user_id,
      status: "joined",
    })),
    profiles: [HOST, PLAYER_A, PLAYER_B, PLAYER_C].map((id, at) => ({
      id,
      display_name: ["Host", "Bilal", "Sam", "Riz"][at],
      avatar_url: null,
      display_tier: null,
      email: PRIVATE,
      phone: PRIVATE,
    })),
    participant_payments: [
      payment(PAYMENT_A, PLAYER_A, "approved"),
      payment(PAYMENT_B, PLAYER_B, "pending", {
        receipt_path: PRIVATE,
        receipt_ocr_status: "done",
        receipt_flags: {},
        manual_review_status: "needs_review",
      }),
    ],
  };
});
afterEach(() => {
  expect(effects.write).not.toHaveBeenCalled();
  expect(effects.audit).not.toHaveBeenCalled();
  expect(effects.notify).not.toHaveBeenCalled();
});

describe("real host read services and output contracts", () => {
  it.each([share, lineup])(
    "keeps host ownership before caller-client reads for $name",
    async (tool) => {
      expectUnavailable(
        await tool.handler({ session_id: SESSION }, context(PLAYER_A)),
        "forbidden",
      );
      expect(authority.user).not.toHaveBeenCalled();
      expect(reads.every((read) => read.client === "authority" && read.table === "sessions")).toBe(
        true,
      );
    },
  );
  it.each([share, lineup])(
    "rejects signed-out callers before service access for $name",
    async (tool) => {
      expectUnavailable(
        await tool.handler({ session_id: SESSION }, context(HOST, false)),
        "unauthenticated",
      );
      expect(authority.service).not.toHaveBeenCalled();
      expect(authority.user).not.toHaveBeenCalled();
    },
  );
  it("preserves the verified admin guard and caller-client role check", async () => {
    authority.admin.mockResolvedValue({ ok: true, userId: ADMIN });
    adminRole = true;
    const result = await readLineup(context(ADMIN));
    expect(hostLineupSchema.parse(content(result).session_lineup).counts.filled).toBe(4);
    expect(callerClient.rpc).toHaveBeenCalledWith("has_role", { _user_id: ADMIN, _role: "admin" });
    expect(reads.filter((read) => read.client === "authority").map((read) => read.table)).toEqual([
      "sessions",
    ]);
  });
  it("preserves an already verified super-admin read when admin-only editability is false", async () => {
    // requireAdmin's verified verdict is the shared authority boundary. The
    // loader's legacy admin-only lookup controls canEdit, which is not output.
    authority.admin.mockResolvedValue({ ok: true, userId: ADMIN });
    adminRole = false;
    const data = hostLineupSchema.parse(content(await readLineup(context(ADMIN))).session_lineup);
    expect(data.counts.filled).toBe(4);
    expect(data).not.toHaveProperty("canEdit");
  });
  it.each(["error", "non-boolean"])(
    "refuses a %s caller role check after the verified admin guard",
    async (kind) => {
      authority.admin.mockResolvedValue({ ok: true, userId: ADMIN });
      if (kind === "error") adminRoleError = { message: PRIVATE };
      else adminRole = "true";
      expectUnavailable(await readLineup(context(ADMIN)));
    },
  );

  it.each(["public", null, "private", "club", "unlisted"])(
    "preserves canonical sharing for visibility %j",
    async (visibility) => {
      tables.sessions[0].visibility = visibility;
      const result = await share.handler({ session_id: SESSION.toUpperCase() }, context());
      const data = hostShareLinksSchema.parse(content(result).share_links);
      expect(data.session_id).toBe(SESSION);
      expect(data.session_url).toBe("https://ilwirsports.app/session/friday-futsal");
      expect(data.join_url).toBe(
        visibility === "public" || visibility === null
          ? "https://ilwirsports.app/join/friday-futsal"
          : null,
      );
      expect(authority.user).not.toHaveBeenCalled();
    },
  );
  it.each([null, "", "  "])(
    "preserves the slug-free branch %j without inventing visibility",
    async (slug) => {
      tables.sessions[0].slug = slug;
      const data = hostShareLinksSchema.parse(
        content(await share.handler({ session_id: SESSION }, context())).share_links,
      );
      expect(data).toMatchObject({
        slug: null,
        session_url: `https://ilwirsports.app/sessions/${SESSION}`,
        join_url: null,
      });
      expect(data).not.toHaveProperty("visibility");
    },
  );
  it("accepts the real wider session slug grammar", async () => {
    tables.sessions[0].slug = "a".repeat(100);
    const data = hostShareLinksSchema.parse(
      content(await share.handler({ session_id: SESSION }, context())).share_links,
    );
    expect(data.slug).toHaveLength(100);
  });
  it.each(["../private", "Friday Futsal", "friday?token=hidden"])(
    "rejects malformed share slug %s",
    async (slug) => {
      tables.sessions[0].slug = slug;
      expectUnavailable(await share.handler({ session_id: SESSION }, context()), "read_incomplete");
    },
  );

  it("keeps real payment semantics, multiple bench players and exact counts without private evidence", async () => {
    const result = await readLineup();
    const data = hostLineupSchema.parse(content(result).session_lineup);
    expect(data).toMatchObject({
      enabled: true,
      bench: 2,
      counts: { starters_needed: 10, filled: 4, open_starting_spots: 8 },
    });
    expect(data.teams[0].spots.map((spot) => [spot.slot, spot.tick])).toEqual([
      ["GK", "Host"],
      ["SUB", "Paid"],
      ["SUB", "Pending host approval"],
    ]);
    expect(data.teams[1].spots[0].tick).toBe("Awaiting payment");
    expect(data.teams.map((team) => team.open_slots)).toEqual([
      ["FIXO", "ALA", "ALA2", "PIVO"],
      ["FIXO", "ALA", "ALA2", "PIVO"],
    ]);
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
    for (const table of [
      "session_lineup_spots",
      "profiles",
      "session_participants",
      "participant_payments",
    ]) {
      expect(reads.find((read) => read.client === "caller" && read.table === table)).toMatchObject({
        count: true,
        limit: table === "participant_payments" ? 1001 : 201,
      });
    }
  });
  it("keeps a genuine missing settings row disabled", async () => {
    tables.session_lineup_settings = [];
    const data = hostLineupSchema.parse(content(await readLineup()).session_lineup);
    expect(data).toMatchObject({
      enabled: false,
      formation: null,
      bench: 0,
      counts: { starters_needed: 0, filled: 0, open_starting_spots: 0 },
    });
    expect(reads.some((read) => read.table === "session_lineup_spots")).toBe(false);
  });
  it("preserves saved formation and open slots while a lineup is disabled", async () => {
    tables.session_lineup_settings[0].enabled = false;
    const data = hostLineupSchema.parse(content(await readLineup()).session_lineup);
    expect(data).toMatchObject({
      enabled: false,
      formation: "1-2-1",
      counts: { starters_needed: 10, filled: 0, open_starting_spots: 10 },
    });
    expect(data.teams[0].open_slots).toEqual(["GK", "FIXO", "ALA", "ALA2", "PIVO"]);
  });
  it("allows a real nullable display name while refusing a missing profile row", async () => {
    tables.profiles[1].display_name = null;
    expect(
      hostLineupSchema.parse(content(await readLineup()).session_lineup).teams[0].spots[1].player,
    ).toBe("Player");
    tables.profiles.splice(1, 1);
    expectUnavailable(await readLineup());
  });
  it("orders complete payment evidence by microsecond time across offsets", async () => {
    tables.participant_payments = [
      payment(PAYMENT_A, PLAYER_A, "approved", { created_at: "2026-11-24T01:00:00.000002Z" }),
      payment(PAYMENT_B, PLAYER_A, "pending", { created_at: "2026-11-24T08:00:00.000001+08:00" }),
    ];
    expect(
      hostLineupSchema.parse(content(await readLineup()).session_lineup).teams[0].spots[1].tick,
    ).toBe("Paid");
    tables.participant_payments[1].created_at = "2026-11-24T01:00:00.000003Z";
    expect(
      hostLineupSchema.parse(content(await readLineup()).session_lineup).teams[0].spots[1].tick,
    ).toBe("Awaiting payment");
  });
});

describe("strict MCP lineup evidence failures", () => {
  it.each([
    "sessions",
    "session_lineup_settings",
    "session_lineup_spots",
    "sports",
    "profiles",
    "session_participants",
    "participant_payments",
  ])("sanitizes failed %s reads instead of returning fallback success", async (table) => {
    controls[`caller:${table}`] = { error: true };
    expectUnavailable(await readLineup());
  });
  it.each(["session_lineup_spots", "profiles", "session_participants", "participant_payments"])(
    "rejects REST-capped %s evidence",
    async (table) => {
      controls[`caller:${table}`] = { cap: 1 };
      expectUnavailable(await readLineup());
    },
  );
  it("refuses missing participant evidence and unexpected session ownership", async () => {
    tables.session_participants.splice(0, 1);
    expectUnavailable(await readLineup());
    controls["caller:sessions"] = {
      response: { data: { ...tables.sessions[0], host_id: PLAYER_A }, error: null },
    };
    expectUnavailable(await readLineup());
  });
  it.each([undefined, null, "4", -1, 1001])(
    "rejects missing or contradictory exact-count evidence %j",
    async (count) => {
      controls["caller:participant_payments"] = {
        response: { data: tables.participant_payments, error: null, count },
      };
      expectUnavailable(await readLineup());
    },
  );
  it.each([undefined, false, ""])(
    "rejects malformed successful read envelope error %j",
    async (error) => {
      controls["caller:participant_payments"] = {
        response: { data: tables.participant_payments, count: 2, error },
      };
      expectUnavailable(await readLineup());
    },
  );
  it.each(["2026-02-30T00:00:00Z", "2026-11-24T00:00:00", "invalid", null])(
    "rejects malformed payment timestamps %j",
    async (created_at) => {
      tables.participant_payments[0].created_at = created_at;
      expectUnavailable(await readLineup());
    },
  );
  it("rejects duplicate or ambiguous payment evidence", async () => {
    tables.participant_payments.push({ ...tables.participant_payments[0] });
    expectUnavailable(await readLineup());
    tables.participant_payments[2].id = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3";
    expectUnavailable(await readLineup());
  });
  it.each([
    ["string enabled", "session_lineup_settings", 0, "enabled", "true"],
    ["invalid player identity", "session_lineup_spots", 0, "user_id", "not-a-user"],
    ["duplicate player", "session_lineup_spots", 1, "user_id", HOST],
    ["duplicate starting slot", "session_lineup_spots", 1, "slot_key", "GK"],
    ["team outside configured count", "session_lineup_spots", 1, "team_index", 3],
    ["malformed name", "profiles", 1, "display_name", { private: PRIVATE }],
    ["unknown participant status", "session_participants", 1, "status", "accepted"],
    ["unknown payment status", "participant_payments", 0, "status", "paid"],
    ["truthy OCR flag", "participant_payments", 1, "receipt_flags", { suspicious: "false" }],
  ] as const)("rejects %s", async (_label, table, at, key, value) => {
    tables[table][at][key] = value;
    expectUnavailable(await readLineup());
  });
  it("rejects a payment returned outside the requested session", async () => {
    controls["caller:participant_payments"] = {
      response: {
        data: [{ ...tables.participant_payments[0], session_id: OTHER_SESSION }],
        count: 1,
        error: null,
      },
    };
    expectUnavailable(await readLineup());
  });
  it("preserves missing-session and provider-exception error paths", async () => {
    controls["caller:sessions"] = { response: { data: null, error: null } };
    expectUnavailable(await readLineup(), "session_not_found");
    controls["authority:sessions"] = { throws: true };
    expectUnavailable(await share.handler({ session_id: SESSION }, context()));
  });
  it("leaves the browser's existing fallback policy unchanged when strict mode is omitted", async () => {
    controls["caller:participant_payments"] = { error: true };
    const view = await loadSessionLineup(callerClient, SESSION, HOST);
    expect(view?.spots.find((spot) => spot.userId === PLAYER_A)?.tick?.label).toBe(
      "Awaiting payment",
    );
    expect(reads.find((read) => read.table === "participant_payments")).toMatchObject({
      count: false,
      limit: Infinity,
    });
    expectUnavailable(await readLineup());
  });
  it("rejects contradictory or private fields at the final output boundary", async () => {
    const valid = hostLineupSchema.parse(content(await readLineup()).session_lineup);
    expectUnavailable(
      hostLineupResult({ ...valid, counts: { ...valid.counts, filled: 0 } }, SESSION),
      "read_incomplete",
    );
    expectUnavailable(
      hostLineupResult({ ...valid, private_details: PRIVATE }, SESSION),
      "read_incomplete",
    );
    const links = hostShareLinksSchema.parse(
      content(await share.handler({ session_id: SESSION }, context())).share_links,
    );
    expectUnavailable(
      hostShareLinksResult(
        { ...links, session_url: "https://outside.invalid/session/friday-futsal" },
        SESSION,
      ),
      "read_incomplete",
    );
    expectUnavailable(hostShareLinksResult(links, OTHER_SESSION), "read_incomplete");
  });
});
