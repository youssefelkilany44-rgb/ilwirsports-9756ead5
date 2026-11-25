// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import roster from "@/lib/mcp/tools/host-get-roster";
import { hostRosterResult, hostRosterSchema } from "@/lib/mcp/host-roster-contracts.server";
import { hostReadErrorSchema } from "@/lib/mcp/host-read-contracts.server";
import { HOST_NOT_ON_ROSTER_NOTE, HOST_ROSTER_LIMIT } from "@/lib/session-host-roster";
import { orderReadTimestampMicros } from "@/lib/store/order-read-timestamp";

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
  enqueueMany: effects.notify,
}));
vi.mock("@/lib/attendance/presence", () => ({ getSessionCheckinCodeCore: vi.fn() }));

const SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff1";
const OTHER_SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff2";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const PLAYER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const WAITING = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const PRIVATE = "PRIVATE_CONTACT_OR_BACKEND_DETAIL";
type Row = Record<string, unknown>;
type Control = { error?: boolean; throws?: boolean; cap?: number; response?: unknown };
type Read = {
  table: string;
  fields: string[];
  exact: boolean;
  maximum: number;
  membership: Array<{ column: string; values: unknown[] }>;
};
interface Query extends PromiseLike<unknown> {
  select(fields: string, options?: { count?: "exact" }): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(value: number): Query;
  maybeSingle(): Promise<unknown>;
  insert(value: unknown): never;
  update(value: unknown): never;
  delete(): never;
}
let tables: Record<string, Row[]>;
let controls: Record<string, Control>;
let reads: Read[];

function equal(left: unknown, right: unknown): boolean {
  const uuid = /^[0-9a-f-]{36}$/i;
  return typeof left === "string" &&
    typeof right === "string" &&
    uuid.test(left) &&
    uuid.test(right)
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}
function query(table: string): Query {
  const filters: Array<(row: Row) => boolean> = [];
  const order: Array<{ column: string; ascending: boolean }> = [];
  const membership: Read["membership"] = [];
  let fields: string[] = [];
  let exact = false;
  let maximum = Infinity;
  const execute = (single = false): unknown => {
    reads.push({ table, fields, exact, maximum, membership });
    const control = controls[table] ?? {};
    if (control.throws) throw new Error(PRIVATE);
    if (control.error) return { data: null, error: { message: PRIVATE } };
    if (Object.prototype.hasOwnProperty.call(control, "response")) return control.response;
    const matching = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
    matching.sort((a, b) => {
      for (const item of order) {
        const left =
          item.column === "joined_at" ? orderReadTimestampMicros(a[item.column]) : a[item.column];
        const right =
          item.column === "joined_at" ? orderReadTimestampMicros(b[item.column]) : b[item.column];
        const direction = item.ascending ? 1 : -1;
        if (typeof left === "bigint" && typeof right === "bigint" && left !== right)
          return (left > right ? 1 : -1) * direction;
        if (typeof left === "string" && typeof right === "string" && left !== right)
          return (left > right ? 1 : -1) * direction;
      }
      return 0;
    });
    // Exact counts describe all matching rows before transport/local caps.
    const selected = matching
      .slice(0, Math.min(maximum, control.cap ?? Infinity))
      .map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])));
    return {
      data: single ? (selected[0] ?? null) : selected,
      error: null,
      ...(exact ? { count: matching.length } : {}),
    };
  };
  const write = (...args: unknown[]): never => {
    effects.write(table, ...args);
    throw new Error("Unexpected write");
  };
  const builder: Query = {
    select: (value, options) => (
      (fields = value.split(",").map((field) => field.trim())),
      (exact = options?.count === "exact"),
      builder
    ),
    eq: (column, value) => (filters.push((row) => equal(row[column], value)), builder),
    in: (column, values) => (
      membership.push({ column, values }),
      filters.push((row) => values.some((value) => equal(row[column], value))),
      builder
    ),
    order: (column, options) => (order.push({ column, ascending: options.ascending }), builder),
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
const serviceClient = {
  from: vi.fn((table: string) => {
    if (!["sessions", "session_participants", "profiles"].includes(table))
      throw new Error("Unexpected table");
    return query(table);
  }),
  rpc: vi.fn(() => {
    throw new Error("Unexpected RPC");
  }),
};
function context(
  userId: unknown = HOST,
  authenticated: unknown = true,
  token: unknown = "synthetic-test-token",
): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => userId,
    getToken: () => token,
  } as unknown as ToolContext;
}
function content(result: unknown): Record<string, unknown> {
  return (result as { structuredContent: Record<string, unknown> }).structuredContent;
}
async function readRoster(ctx = context(), sessionId = SESSION) {
  return roster.handler({ session_id: sessionId }, ctx);
}
function unavailable(result: unknown, code = "read_incomplete") {
  expect(result).toMatchObject({ isError: true });
  expect(hostReadErrorSchema.parse(content(result).error).code).toBe(code);
  expect(Object.keys(content(result))).toEqual(["error"]);
  expect(JSON.stringify(result)).not.toContain(PRIVATE);
}
function participant(userId: string, status = "joined", joinedAt = "2026-11-01T00:00:00Z"): Row {
  return { session_id: SESSION, user_id: userId, status, joined_at: joinedAt };
}
function profile(id: string, displayName: string): Row {
  return {
    id,
    display_name: displayName,
    username: displayName.toLowerCase(),
    phone: PRIVATE,
    email: PRIVATE,
  };
}
function fillRoster(total: number) {
  tables.session_participants = [];
  tables.profiles = [];
  for (let n = 0; n < total; n++) {
    const id = `00000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`;
    tables.session_participants.push(participant(id));
    tables.profiles.push(profile(id, `Player ${n + 1}`));
  }
}
beforeEach(() => {
  vi.clearAllMocks();
  authority.service.mockReturnValue(serviceClient);
  authority.admin.mockResolvedValue({ ok: false, code: "forbidden" });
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
        include_host: true,
        payment_qr_url: PRIVATE,
        qr_token: PRIVATE,
      },
    ],
    session_participants: [
      participant(WAITING, "waitlist", "2026-11-01T00:00:00.000003Z"),
      participant(PLAYER, "joined", "2026-11-01T00:00:00.000002Z"),
      participant(HOST, "attended", "2026-11-01T00:00:00.000001Z"),
    ],
    profiles: [profile(WAITING, "Sam"), profile(PLAYER, "Bilal"), profile(HOST, "Host")],
  };
});
afterEach(() => {
  expect(effects.write).not.toHaveBeenCalled();
  expect(effects.audit).not.toHaveBeenCalled();
  expect(effects.notify).not.toHaveBeenCalled();
  expect(serviceClient.rpc).not.toHaveBeenCalled();
  expect(authority.user).not.toHaveBeenCalled();
});

describe("canonical roster authority, sharing and complete evidence", () => {
  it.each(["public", null, "private", "club", "unlisted"])(
    "uses observed visibility %j instead of defaulting an unselected field to public",
    async (visibility) => {
      tables.sessions[0].visibility = visibility;
      const result = await readRoster(context(), SESSION.toUpperCase());
      expect(result).not.toMatchObject({ isError: true });
      const data = hostRosterSchema.parse(content(result).roster);
      expect(data.share_link).toBe(
        visibility === "public" || visibility === null
          ? "https://ilwirsports.app/join/friday-futsal"
          : `https://ilwirsports.app/sessions/${SESSION}`,
      );
      expect(data).toMatchObject({
        session_id: SESSION,
        host_plays: true,
        host_on_roster: true,
        host_note: null,
        joined_count: 2,
        waitlist_count: 1,
      });
      expect(data.players.map((player) => [player.display_name, player.status])).toEqual([
        ["Host", "attended"],
        ["Bilal", "joined"],
        ["Sam", "waitlist"],
      ]);
      expect(reads.filter((read) => read.table === "sessions")).toHaveLength(1);
      expect(reads[0].fields).toEqual(
        expect.arrayContaining(["visibility", "include_host", "slug"]),
      );
      expect(JSON.stringify(result)).not.toContain(PRIVATE);
    },
  );
  it.each([null, "", "  "])("uses the existing ID fallback for slug %j", async (slug) => {
    tables.sessions[0].slug = slug;
    expect(hostRosterSchema.parse(content(await readRoster()).roster).share_link).toBe(
      `https://ilwirsports.app/sessions/${SESSION}`,
    );
  });
  it("accepts the canonical 180-character slug grammar and preserves over-capacity evidence", async () => {
    tables.sessions[0].slug = "a".repeat(180);
    tables.sessions[0].capacity = 1;
    const data = hostRosterSchema.parse(content(await readRoster()).roster);
    expect(data.share_link).toBe(`https://ilwirsports.app/join/${"a".repeat(180)}`);
    expect(data.joined_count).toBe(2);
    expect(data.capacity).toBe(1);
  });
  it.each([false, "true", 1, null])(
    "requires explicit authentication %j before service access",
    async (authenticated) => {
      unavailable(await readRoster(context(HOST, authenticated)), "unauthenticated");
      expect(authority.service).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["not-a-uuid", "token"],
    [HOST, ""],
    [HOST, false],
  ])("rejects malformed caller/token evidence %j", async (userId, token) => {
    unavailable(await readRoster(context(userId, true, token)), "unauthenticated");
    expect(authority.service).not.toHaveBeenCalled();
  });
  it("retains ownership and matched verified-admin authority before any roster read", async () => {
    unavailable(await readRoster(context(PLAYER)), "forbidden");
    expect(reads.map((read) => read.table)).toEqual(["sessions"]);
    reads = [];
    authority.admin.mockResolvedValue({ ok: true, userId: ADMIN });
    expect(
      hostRosterSchema.parse(content(await readRoster(context(ADMIN))).roster).players,
    ).toHaveLength(3);
    reads = [];
    authority.admin.mockResolvedValue({ ok: true, userId: HOST });
    unavailable(await readRoster(context(ADMIN)), "role_check_failed");
    expect(reads.map((read) => read.table)).toEqual(["sessions"]);
  });
  it("preserves missing-session, malformed-session and invalid-input errors", async () => {
    unavailable(await readRoster(context(), "invalid"), "invalid_input");
    expect(authority.service).not.toHaveBeenCalled();
    controls.sessions = { response: { data: null, error: null } };
    unavailable(await readRoster(), "not_found");
    controls.sessions = {
      response: { data: { ...tables.sessions[0], id: OTHER_SESSION }, error: null },
    };
    unavailable(await readRoster(), "read_failed");
  });
  it("preserves nullable names and distinct people with identical display names", async () => {
    tables.profiles[0].display_name = null;
    tables.profiles[0].username = null;
    tables.profiles[1].display_name = "Host";
    const data = hostRosterSchema.parse(content(await readRoster()).roster);
    expect(data.players[2]).toMatchObject({ display_name: null, handle: null });
    expect(data.players.filter((player) => player.display_name === "Host")).toHaveLength(2);
  });
  it("keeps a waitlisted host on the roster and preserves include_host false", async () => {
    tables.session_participants[2].status = "waitlist";
    tables.sessions[0].include_host = false;
    const data = hostRosterSchema.parse(content(await readRoster()).roster);
    expect(data).toMatchObject({
      host_plays: false,
      host_on_roster: true,
      host_note: null,
      joined_count: 1,
      waitlist_count: 2,
    });
  });
  it("reports genuine empty evidence without reading profiles or inventing a seated host", async () => {
    tables.session_participants = [];
    const data = hostRosterSchema.parse(content(await readRoster()).roster);
    expect(data).toMatchObject({
      players: [],
      joined_count: 0,
      waitlist_count: 0,
      host_on_roster: false,
      host_note: HOST_NOT_ON_ROSTER_NOTE,
    });
    expect(reads.map((read) => read.table)).toEqual(["sessions", "session_participants"]);
  });
  it("orders complete evidence across offset and microsecond timestamps with a deterministic tie-break", async () => {
    tables.session_participants = [
      participant(WAITING, "waitlist", "2026-11-01T08:00:00.000002+08:00"),
      participant(PLAYER, "joined", "2026-11-01T00:00:00.000002Z"),
      participant(HOST, "attended", "2026-11-01T00:00:00.000001Z"),
    ];
    expect(
      hostRosterSchema
        .parse(content(await readRoster()).roster)
        .players.map((player) => player.display_name),
    ).toEqual(["Host", "Bilal", "Sam"]);
  });
  it("verifies all 1000 rows and exact profile membership in batches of at most 100", async () => {
    fillRoster(HOST_ROSTER_LIMIT);
    const data = hostRosterSchema.parse(content(await readRoster()).roster);
    expect(data.players).toHaveLength(1000);
    expect(data.joined_count).toBe(1000);
    expect(reads.find((read) => read.table === "session_participants")).toMatchObject({
      exact: true,
      maximum: 1001,
    });
    const profileReads = reads.filter((read) => read.table === "profiles");
    expect(profileReads).toHaveLength(10);
    expect(
      profileReads.every(
        (read) => read.exact && read.maximum === 101 && read.membership[0].values.length === 100,
      ),
    ).toBe(true);
  });
  it("refuses 1001 matching rows even when the REST response stops at 1000", async () => {
    fillRoster(HOST_ROSTER_LIMIT + 1);
    controls.session_participants = { cap: 1000 };
    unavailable(await readRoster());
    expect(reads.some((read) => read.table === "profiles")).toBe(false);
  });
});

describe("unavailable roster evidence and strict public output", () => {
  it.each(["sessions", "session_participants", "profiles"])(
    "sanitizes failed %s reads",
    async (table) => {
      controls[table] = { error: true };
      unavailable(await readRoster(), "read_failed");
    },
  );
  it.each(["sessions", "session_participants", "profiles"])(
    "sanitizes thrown %s reads",
    async (table) => {
      controls[table] = { throws: true };
      unavailable(await readRoster(), "read_failed");
    },
  );
  it.each([undefined, false, ""])(
    "rejects malformed session success error %j before downstream reads",
    async (error) => {
      controls.sessions = { response: { data: tables.sessions[0], error } };
      unavailable(await readRoster(), "read_failed");
      expect(reads.map((read) => read.table)).toEqual(["sessions"]);
      expect(authority.admin).not.toHaveBeenCalled();
    },
  );
  it.each(["session_participants", "profiles"])("rejects truncated %s evidence", async (table) => {
    controls[table] = { cap: 1 };
    unavailable(await readRoster());
  });
  it.each([undefined, null, "3", false, -1, 2, 1001])(
    "rejects missing or contradictory exact count %j",
    async (count) => {
      controls.session_participants = {
        response: { data: tables.session_participants, error: null, count },
      };
      unavailable(await readRoster());
    },
  );
  it.each([undefined, false, ""])(
    "rejects a malformed success-envelope error %j",
    async (error) => {
      controls.session_participants = {
        response: { data: tables.session_participants, error, count: 3 },
      };
      unavailable(await readRoster());
    },
  );
  it("does not reinterpret null result data as an empty roster", async () => {
    controls.session_participants = { response: { data: null, error: null, count: 0 } };
    unavailable(await readRoster());
  });
  it("refuses missing profiles instead of inventing null names", async () => {
    tables.profiles.pop();
    unavailable(await readRoster());
  });
  it("refuses oversized names and titles instead of truncating their meaning", async () => {
    tables.profiles[0].display_name = "x".repeat(257);
    unavailable(await readRoster());
    tables.profiles[0].display_name = "Sam";
    tables.sessions[0].title = "x".repeat(501);
    unavailable(await readRoster());
  });
  it("refuses duplicate and out-of-session participant evidence", async () => {
    tables.session_participants.push({ ...tables.session_participants[0] });
    unavailable(await readRoster());
    controls.session_participants = {
      response: {
        data: [{ ...tables.session_participants[0], session_id: OTHER_SESSION }],
        error: null,
        count: 1,
      },
    };
    unavailable(await readRoster());
  });
  it("refuses duplicate or wrong-identity profiles even with a matching exact count", async () => {
    const selected = tables.profiles.map((row) => ({
      id: row.id,
      display_name: row.display_name,
      username: row.username,
    }));
    controls.profiles = {
      response: { data: [selected[0], selected[0], selected[2]], error: null, count: 3 },
    };
    unavailable(await readRoster());
    controls.profiles = {
      response: {
        data: [...selected.slice(0, 2), { ...selected[2], id: ADMIN }],
        error: null,
        count: 3,
      },
    };
    unavailable(await readRoster());
  });
  it.each([
    ["missing visibility", "sessions", 0, "visibility", undefined],
    ["unknown visibility", "sessions", 0, "visibility", "club_only"],
    ["missing host setting", "sessions", 0, "include_host", undefined],
    ["null host setting", "sessions", 0, "include_host", null],
    ["truthy host setting", "sessions", 0, "include_host", "false"],
    ["invalid capacity", "sessions", 0, "capacity", "14"],
    ["invalid title", "sessions", 0, "title", { private: PRIVATE }],
    ["empty title", "sessions", 0, "title", "   "],
    ["unsafe slug", "sessions", 0, "slug", "../private"],
    ["missing slug", "sessions", 0, "slug", undefined],
    ["unknown participant status", "session_participants", 0, "status", "unknown"],
    ["invalid user", "session_participants", 0, "user_id", "not-a-user"],
    ["invalid date", "session_participants", 0, "joined_at", "2026-02-30T00:00:00Z"],
    ["missing timezone", "session_participants", 0, "joined_at", "2026-11-01T00:00:00"],
    ["missing date", "session_participants", 0, "joined_at", null],
    ["invalid name", "profiles", 0, "display_name", { private: PRIVATE }],
    ["missing name", "profiles", 0, "display_name", undefined],
    ["invalid handle", "profiles", 0, "username", false],
  ] as const)("rejects %s without a successful roster", async (_label, table, at, key, value) => {
    tables[table][at][key] = value;
    // A real status filter excludes unknown states. Force this one malformed
    // returned row through the response to test the reader's independent check.
    if (key === "status")
      controls.session_participants = {
        response: { data: tables.session_participants, error: null, count: 3 },
      };
    unavailable(await readRoster());
  });
  it("rejects unexpected private fields even when a provider returns them beyond the projection", async () => {
    controls.session_participants = {
      response: {
        data: [{ ...tables.session_participants[0], private_contact: PRIVATE }],
        error: null,
        count: 1,
      },
    };
    unavailable(await readRoster());
  });
  it("rejects contradictory counts, host flags, foreign links and private output fields", async () => {
    const valid = hostRosterSchema.parse(content(await readRoster()).roster);
    for (const payload of [
      { ...valid, joined_count: 0 },
      { ...valid, host_on_roster: false },
      { ...valid, host_note: HOST_NOT_ON_ROSTER_NOTE },
      { ...valid, share_link: `https://ilwirsports.app/sessions/${OTHER_SESSION}` },
      { ...valid, share_link: "https://outside.invalid/join/friday-futsal" },
      { ...valid, phone: PRIVATE },
      { ...valid, players: [{ ...valid.players[0], email: PRIVATE }, ...valid.players.slice(1)] },
    ])
      unavailable(hostRosterResult(payload, SESSION));
    unavailable(hostRosterResult(valid, OTHER_SESSION));
  });
});
