// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { hostRemovePlayer, requireSessionHost } from "@/lib/session-host-ops.server";

const authority = vi.hoisted(() => ({ service: vi.fn(), admin: vi.fn() }));
const notifications = vi.hoisted(() => ({
  one: vi.fn(async () => ({})),
  many: vi.fn(async () => ({})),
}));
vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/mcp/tools/_admin")>()),
  supabaseServiceRole: authority.service,
  requireAdmin: authority.admin,
}));
vi.mock("@/lib/notify.server", () => ({
  enqueueNotification: notifications.one,
  enqueueMany: notifications.many,
}));
vi.mock("@/lib/attendance/presence", () => ({ getSessionCheckinCodeCore: vi.fn() }));

type Row = Record<string, unknown>;
type Write = { table: string; op: "insert" | "update"; payload: Row };
type QueryResult = { data: unknown; error: unknown; count?: number };
interface Query extends PromiseLike<QueryResult> {
  select(fields?: string, options?: { head?: boolean }): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  order(column: string, options?: { ascending?: boolean }): Query;
  limit(value: number): Query;
  insert(value: Row): Query;
  update(value: Row): Query;
  maybeSingle(): Promise<QueryResult>;
}
const SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff1";
const OTHER_SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff2";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const STRANGER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const PLAYER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const WAITER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const PARTICIPANT = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const WAITING_PARTICIPANT = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2";
const PAYMENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const PRIVATE_DETAIL = "PRIVATE_PROVIDER_OR_DATABASE_DETAIL";

let state: {
  session: unknown;
  sessionError: unknown;
  sessionThrows: boolean;
  tables: Record<string, Row[]>;
  receipt: unknown;
  rpcError: unknown;
  rpcThrows: boolean;
  beforeRelease?: () => void;
};
let writes: Write[];

function query(table: string): Query {
  const filters: Array<(row: Row) => boolean> = [];
  let operation: "select" | "insert" | "update" = "select";
  let payload: Row = {};
  let head = false;
  let limit = Infinity;
  const orders: Array<{ column: string; ascending: boolean }> = [];
  const execute = (single = false): QueryResult => {
    if (table === "sessions") {
      if (state.sessionThrows) throw new Error(PRIVATE_DETAIL);
      return { data: state.session, error: state.sessionError };
    }
    const rows = state.tables[table] ?? (state.tables[table] = []);
    if (operation === "insert") {
      writes.push({ table, op: "insert", payload });
      rows.push({ ...payload });
      return { data: [payload], error: null };
    }
    const matching = rows.filter((row) => filters.every((filter) => filter(row)));
    if (operation === "update") {
      writes.push({ table, op: "update", payload });
      for (const row of matching) Object.assign(row, payload);
      return { data: matching, error: null };
    }
    if (head) return { data: null, error: null, count: matching.length };
    const selected = matching
      .slice()
      .sort((left, right) => {
        for (const { column, ascending } of orders) {
          const diff = String(left[column] ?? "").localeCompare(String(right[column] ?? ""));
          if (diff) return ascending ? diff : -diff;
        }
        return 0;
      })
      .slice(0, limit)
      .map((row) => ({ ...row }));
    return { data: single ? (selected[0] ?? null) : selected, error: null };
  };
  const builder: Query = {
    select: (_fields?: string, options?: { head?: boolean }) => (
      (head = options?.head === true),
      builder
    ),
    eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), builder),
    in: (column: string, values: unknown[]) => (
      filters.push((row) => values.includes(row[column])),
      builder
    ),
    order: (column: string, options?: { ascending?: boolean }) => (
      orders.push({ column, ascending: options?.ascending !== false }),
      builder
    ),
    limit: (value: number) => ((limit = value), builder),
    insert: (value: Row) => ((operation = "insert"), (payload = value), builder),
    update: (value: Row) => ((operation = "update"), (payload = value), builder),
    maybeSingle: async () => execute(true),
    then: (resolve, reject) =>
      Promise.resolve()
        .then(() => execute())
        .then(resolve, reject),
  };
  return builder;
}

const client = {
  from: vi.fn((table: string) => query(table)),
  rpc: vi.fn(async (_name: string, params: Row) => {
    if (state.rpcThrows) throw new Error(PRIVATE_DETAIL);
    if (state.rpcError) return { data: null, error: state.rpcError };
    state.beforeRelease?.();
    const receipt = state.receipt as Row | null;
    // The RPC may already have changed database state. A rejected receipt is
    // only proof that this service stopped its follow-up effects, not rollback.
    if (receipt?.updated === true && receipt.status === "kicked") {
      const player = state.tables.session_participants.find(
        (row) => row.session_id === params.p_session_id && row.user_id === params.p_user_id,
      );
      if (player) player.status = "kicked";
      const waiter = state.tables.session_participants.find(
        (row) => row.session_id === params.p_session_id && row.user_id === receipt.promoted_user_id,
      );
      if (waiter) waiter.status = "joined";
    }
    return { data: state.receipt, error: null };
  }),
};

function context(overrides: Record<string, unknown> = {}): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => HOST,
    getToken: () => "signed-test-token",
    ...overrides,
  } as unknown as ToolContext;
}
function receipt(overrides: Row = {}) {
  return {
    updated: true,
    status: "kicked",
    previous_status: "joined",
    promoted_user_id: null,
    ...overrides,
  };
}
const remove = () =>
  hostRemovePlayer(context(), {
    session_id: SESSION,
    user_id: PLAYER,
    reason: "Host requested removal",
    refund_owed: true,
    confirm: true,
  });
function noFollowUpEffects() {
  expect(writes).toEqual([]);
  expect(state.tables.participant_payments[0].status).toBe("approved");
  expect(notifications.one).not.toHaveBeenCalled();
  expect(notifications.many).not.toHaveBeenCalled();
  expect(
    client.rpc.mock.calls.every(
      ([name]) => name === "release_session_participant_and_promote_waitlist",
    ),
  ).toBe(true);
}

beforeEach(() => {
  vi.clearAllMocks();
  authority.service.mockReset().mockReturnValue(client);
  authority.admin
    .mockReset()
    .mockResolvedValue({ ok: false, code: "forbidden", error: "Admin access required." });
  writes = [];
  state = {
    session: {
      id: SESSION,
      host_id: HOST,
      title: "Friday Futsal",
      start_at: "2026-12-01T12:00:00Z",
      end_at: null,
      capacity: 10,
      fee_cents: 1500,
      currency: "MYR",
      venue_name: "Arena",
      venue_address: null,
      description: null,
      joins_locked: false,
      status: "scheduled",
      slug: "friday-futsal",
      visibility: "public",
    },
    sessionError: null,
    sessionThrows: false,
    receipt: receipt(),
    rpcError: null,
    rpcThrows: false,
    tables: {
      session_participants: [
        {
          id: PARTICIPANT,
          session_id: SESSION,
          user_id: PLAYER,
          status: "joined",
          joined_at: "2026-11-20T00:00:00Z",
        },
        {
          id: WAITING_PARTICIPANT,
          session_id: SESSION,
          user_id: WAITER,
          status: "waitlist",
          joined_at: "2026-11-21T00:00:00Z",
        },
      ],
      participant_payments: [
        {
          id: PAYMENT,
          session_id: SESSION,
          user_id: PLAYER,
          status: "approved",
          amount_cents: 1500,
          created_at: "2026-11-20T00:00:00Z",
        },
      ],
      profiles: [
        { id: PLAYER, display_name: "Player", username: "player" },
        { id: WAITER, display_name: "Waiter" },
      ],
    },
  };
});

describe("session host authority boundary", () => {
  it.each([undefined, null, "", " \t", false, 1, {}, [], "not-a-uuid"])(
    "rejects malformed principal %j before service access",
    async (identity) => {
      const result = await requireSessionHost(context({ getUserId: () => identity }), SESSION);
      expect(result).toMatchObject({ ok: false, code: "unauthenticated" });
      expect(authority.service).not.toHaveBeenCalled();
      expect(authority.admin).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, null, "", " \t", false, 1, {}, []])(
    "rejects missing or non-string token %j before service access",
    async (token) => {
      const result = await requireSessionHost(context({ getToken: () => token }), SESSION);
      expect(result).toMatchObject({ ok: false, code: "unauthenticated" });
      expect(authority.service).not.toHaveBeenCalled();
    },
  );

  it.each([false, "true", 1, {}, [], null])(
    "requires explicit authenticated true, rejecting %j",
    async (authenticated) => {
      const result = await requireSessionHost(
        context({ isAuthenticated: () => authenticated }),
        SESSION,
      );
      expect(result).toMatchObject({ ok: false, code: "unauthenticated" });
      expect(authority.service).not.toHaveBeenCalled();
    },
  );

  it.each(["isAuthenticated", "getUserId", "getToken"])(
    "sanitizes a throwing %s before service access",
    async (method) => {
      const result = await requireSessionHost(
        context({
          [method]: () => {
            throw new Error(PRIVATE_DETAIL);
          },
        }),
        SESSION,
      );
      expect(result).toMatchObject({ ok: false, code: "unauthenticated" });
      expect(JSON.stringify(result)).not.toContain(PRIVATE_DETAIL);
      expect(authority.service).not.toHaveBeenCalled();
    },
  );

  it("rejects an invalid requested session identity before service access", async () => {
    expect(await requireSessionHost(context(), "not-a-session")).toMatchObject({
      ok: false,
      code: "invalid_input",
    });
    expect(authority.service).not.toHaveBeenCalled();
  });

  it("accepts the verified host and a matching verified admin identity", async () => {
    expect(
      await requireSessionHost(context({ getUserId: () => HOST.toUpperCase() }), SESSION),
    ).toMatchObject({ ok: true, userId: HOST, asAdmin: false });
    expect(authority.admin).not.toHaveBeenCalled();
    authority.admin.mockResolvedValue({ ok: true, userId: ADMIN });
    expect(await requireSessionHost(context({ getUserId: () => ADMIN }), SESSION)).toMatchObject({
      ok: true,
      userId: ADMIN,
      asAdmin: true,
    });
    expect(authority.admin).toHaveBeenCalledTimes(1);
  });

  it.each([
    undefined,
    false,
    [],
    {},
    { id: SESSION, host_id: null },
    { id: SESSION, host_id: "" },
    { id: SESSION, host_id: "not-a-user" },
    { id: OTHER_SESSION, host_id: HOST },
  ])("rejects malformed or out-of-scope ownership evidence %j", async (row) => {
    state.session = row;
    expect(await requireSessionHost(context(), SESSION)).toMatchObject({
      ok: false,
      code: "read_failed",
    });
    expect(authority.admin).not.toHaveBeenCalled();
  });

  it("distinguishes a missing session from an unreadable session", async () => {
    state.session = null;
    expect(await requireSessionHost(context(), SESSION)).toMatchObject({
      ok: false,
      code: "not_found",
    });
    state.sessionError = { message: PRIVATE_DETAIL };
    const result = await requireSessionHost(context(), SESSION);
    expect(result).toMatchObject({ ok: false, code: "read_failed" });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_DETAIL);
  });

  it.each(["service", "session", "admin"])(
    "sanitizes a thrown %s dependency failure",
    async (stage) => {
      if (stage === "service")
        authority.service.mockImplementation(() => {
          throw new Error(PRIVATE_DETAIL);
        });
      if (stage === "session") state.sessionThrows = true;
      if (stage === "admin") authority.admin.mockRejectedValue(new Error(PRIVATE_DETAIL));
      const result = await requireSessionHost(
        context({ getUserId: () => (stage === "admin" ? ADMIN : HOST) }),
        SESSION,
      );
      expect(result).toMatchObject({
        ok: false,
        code: stage === "admin" ? "role_check_failed" : "read_failed",
      });
      expect(JSON.stringify(result)).not.toContain(PRIVATE_DETAIL);
    },
  );

  it.each([
    null,
    { ok: "true", userId: ADMIN },
    { ok: true, userId: STRANGER },
    { ok: false, code: "role_check_failed", error: PRIVATE_DETAIL },
  ])("rejects malformed or mismatched admin authority %j", async (admin) => {
    authority.admin.mockResolvedValue(admin);
    const result = await requireSessionHost(context({ getUserId: () => ADMIN }), SESSION);
    expect(result).toMatchObject({ ok: false, code: "role_check_failed" });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_DETAIL);
  });

  it("preserves a genuine non-admin permission denial", async () => {
    expect(await requireSessionHost(context({ getUserId: () => STRANGER }), SESSION)).toMatchObject(
      { ok: false, code: "forbidden" },
    );
  });
});

describe("atomic host removal receipt boundary", () => {
  it.each([
    ["string false", receipt({ updated: "false" })],
    ["numeric true", receipt({ updated: 1 })],
    ["object flag", receipt({ updated: {} })],
    ["array flag", receipt({ updated: [] })],
    ["missing flag", receipt({ updated: undefined })],
    ["null receipt", null],
    ["array receipt", [receipt()]],
    ["wrong resulting status", receipt({ status: "left" })],
    ["missing previous status", receipt({ previous_status: undefined })],
    ["attended previous status", receipt({ previous_status: "attended" })],
    ["missing promotion field", receipt({ promoted_user_id: undefined })],
    ["malformed promoted identity", receipt({ promoted_user_id: "not-a-user" })],
    ["removed player promoted", receipt({ promoted_user_id: PLAYER })],
    [
      "waitlist removal with promotion",
      receipt({ previous_status: "waitlist", promoted_user_id: WAITER }),
    ],
    ["no-op with promotion", { updated: false, status: "left", promoted_user_id: WAITER }],
    ["no-op missing promotion field", { updated: false, status: "left" }],
    [
      "no-op with transition history",
      { updated: false, status: "left", previous_status: "joined", promoted_user_id: null },
    ],
  ] as const)(
    "rejects %s before follow-up audit, refund obligation, or notification",
    async (_label, invalid) => {
      state.receipt = invalid;
      expect(await remove()).toMatchObject({ ok: false, code: "update_failed" });
      expect(client.rpc).toHaveBeenCalledTimes(1);
      noFollowUpEffects();
    },
  );

  it("preserves a valid host removal, explicit refund obligation and authoritative promotion", async () => {
    state.receipt = receipt({ promoted_user_id: WAITER });
    const result = await remove();
    expect(result).toMatchObject({
      ok: true,
      data: {
        removed: true,
        previous_status: "joined",
        promoted_from_waitlist: true,
        refund: { recorded: true, money_moved: false },
      },
    });
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledWith("release_session_participant_and_promote_waitlist", {
      p_session_id: SESSION,
      p_user_id: PLAYER,
      p_rsvp_at: expect.any(String),
      p_actor_id: HOST,
      p_action: "host_kick",
    });
    expect(writes.find((write) => write.table === "payment_refund_events")?.payload).toMatchObject({
      payment_id: PAYMENT,
      action: "manual_host_refund",
      actor_id: HOST,
      amount_cents: 1500,
    });
    expect(state.tables.participant_payments[0].status).toBe("refund_requested");
    expect(notifications.one).toHaveBeenCalledTimes(2);
    expect(notifications.one).toHaveBeenCalledWith(
      expect.objectContaining({ userId: WAITER, type: "waitlist_promoted" }),
    );
    expect(notifications.one).toHaveBeenCalledWith(
      expect.objectContaining({ userId: PLAYER, type: "session_removed" }),
    );
  });

  it("uses the authoritative previous status rather than the pre-RPC preview", async () => {
    state.receipt = receipt({ previous_status: "waitlist" });
    expect(await remove()).toMatchObject({
      ok: true,
      data: { removed: true, previous_status: "waitlist", promoted_from_waitlist: false },
    });
    expect(
      writes.find(
        (write) => write.table === "attendance_audit_log" && write.payload.action === "remove",
      )?.payload.previous_status,
    ).toBe("waitlist");
  });

  it.each(["left", "kicked"])(
    "preserves a coherent unchanged %s receipt with no follow-up effects",
    async (status) => {
      state.receipt = { updated: false, status, promoted_user_id: null };
      expect(await remove()).toEqual({
        ok: true,
        data: { session_id: SESSION, unchanged: true, status },
      });
      noFollowUpEffects();
    },
  );

  it.each([null, "joined", "waitlist", "attended"])(
    "does not claim removal for unchanged status %j",
    async (status) => {
      state.receipt = { updated: false, status, promoted_user_id: null };
      expect(await remove()).toMatchObject({ ok: false, code: "update_failed" });
      noFollowUpEffects();
    },
  );

  it("does not notify a stale preview waiter joined by another transition", async () => {
    state.beforeRelease = () => {
      state.tables.session_participants[1].status = "joined";
    };
    expect(await remove()).toMatchObject({
      ok: true,
      data: { removed: true, promoted_from_waitlist: false },
    });
    expect(state.tables.session_participants[1].status).toBe("joined");
    expect(notifications.one).toHaveBeenCalledTimes(1);
    expect(notifications.one).toHaveBeenCalledWith(
      expect.objectContaining({ userId: PLAYER, type: "session_removed" }),
    );
    expect(
      writes.some(
        (write) =>
          write.table === "attendance_audit_log" && write.payload.action === "waitlist_promote",
      ),
    ).toBe(false);
  });

  it("sanitizes an RPC exception without follow-up effects", async () => {
    state.rpcThrows = true;
    const result = await remove();
    expect(result).toMatchObject({ ok: false, code: "update_failed" });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_DETAIL);
    noFollowUpEffects();
  });

  it.each([
    ["55P03", "session_busy_retry"],
    ["42501", "update_failed"],
  ])("preserves RPC %s failure without leaking provider detail", async (rpcCode, resultCode) => {
    state.rpcError = { code: rpcCode, message: PRIVATE_DETAIL };
    const result = await remove();
    expect(result).toMatchObject({ ok: false, code: resultCode });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_DETAIL);
    noFollowUpEffects();
  });
});
