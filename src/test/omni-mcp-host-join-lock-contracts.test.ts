// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, type ToolContext } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import tool from "@/lib/mcp/tools/host-set-join-lock";
import { hostSetJoinLock } from "@/lib/session-host-ops.server";
import {
  hostJoinLockErrorSchema,
  hostJoinLockInputSchema,
  hostJoinLockResult,
  hostJoinLockSchema,
} from "@/lib/mcp/host-join-lock-contracts.server";
import { wrapTools } from "@/lib/mcp/_telemetry";

const boundary = vi.hoisted(() => ({ createClient: vi.fn(), notify: vi.fn() }));
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: boundary.createClient,
}));
vi.mock("@/lib/notify.server", () => ({ enqueueMany: boundary.notify }));
vi.mock("@/lib/attendance/presence", () => ({ getSessionCheckinCodeCore: vi.fn() }));

const SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff1";
const OTHER_SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff2";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const PLAYER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const PRIVATE = "PRIVATE_JOIN_LOCK_DRIVER_DETAIL";
type Row = Record<string, unknown>;
type Event = {
  table: string;
  kind: "read" | "update" | "insert";
  fields: string[];
  equals: Array<[string, unknown]>;
  payload?: Row;
};
interface Query extends PromiseLike<unknown> {
  select(fields: string): Query;
  update(value: Row): Query;
  insert(value: Row): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  maybeSingle(): Promise<unknown>;
}
let session: Row | null;
let events: Event[];
let beforeUpdate: (() => void) | undefined;
let readReply: { value: unknown } | undefined;
let updateReply: { value: unknown } | undefined;
let updateThrows: boolean;
let sideEffectThrow: string | undefined;
let sideEffectError: string | undefined;
const roles = new Map<string, readonly string[]>();
const tokenActors = new Map<string, string>();

function equal(left: unknown, right: unknown) {
  return typeof left === "string" && typeof right === "string" && /^[0-9a-f-]{36}$/i.test(left)
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}
function query(table: string): Query {
  const event: Event = { table, kind: "read", fields: [], equals: [] };
  const memberships: Array<[string, unknown[]]> = [];
  const matches = (row: Row) =>
    event.equals.every(([key, value]) => equal(row[key], value)) &&
    memberships.every(([key, values]) => values.some((value) => equal(row[key], value)));
  const project = (row: Row) =>
    Object.fromEntries(event.fields.map((field) => [field, row[field]]));
  const execute = (): unknown => {
    events.push({ ...event, fields: [...event.fields], equals: [...event.equals] });
    if (table === "sessions") {
      if (event.kind === "read") {
        if (readReply) return readReply.value;
        return { data: session && matches(session) ? project(session) : null, error: null };
      }
      expect(event.kind).toBe("update");
      beforeUpdate?.();
      const matched = session !== null && matches(session);
      if (matched && session) session = { ...session, ...event.payload };
      // Model a committed update whose acknowledgement is lost or malformed.
      if (updateThrows) throw new Error(PRIVATE);
      if (updateReply) return updateReply.value;
      return { data: matched && session ? project(session) : null, error: null };
    }
    if (event.kind === "insert") {
      if (sideEffectThrow === table) throw new Error(PRIVATE);
      return { data: null, error: sideEffectError === table ? { message: PRIVATE } : null };
    }
    expect(table).toBe("session_participants");
    const participants = [{ session_id: SESSION, user_id: PLAYER, status: "joined" }];
    return { data: participants.filter(matches).map(project), error: null };
  };
  const builder: Query = {
    select: (fields) => ((event.fields = fields.split(",").map((field) => field.trim())), builder),
    update: (value) => ((event.kind = "update"), (event.payload = value), builder),
    insert: (value) => ((event.kind = "insert"), (event.payload = value), builder),
    eq: (column, value) => (event.equals.push([column, value]), builder),
    in: (column, values) => (memberships.push([column, values]), builder),
    maybeSingle: async () => execute(),
    then: (resolve, reject) => Promise.resolve().then(execute).then(resolve, reject),
  };
  return builder;
}
const service = { from: (table: string) => query(table) };
function fakeClient(
  _url: unknown,
  _key: unknown,
  options?: { global?: { headers?: Record<string, string> } },
) {
  const authorization = options?.global?.headers?.Authorization;
  if (!authorization) return service;
  const actor = tokenActors.get(authorization.replace(/^Bearer /, ""));
  return {
    rpc: async (name: string, args: Record<string, unknown>) => {
      expect(name).toBe("has_role");
      expect(args._user_id).toBe(actor);
      return {
        data:
          typeof actor === "string" &&
          typeof args._role === "string" &&
          roles.get(actor)?.includes(args._role) === true,
        error: null,
      };
    },
  };
}
function context(
  user: unknown = HOST,
  authenticated: unknown = true,
  access: unknown = "test-host-token",
): ToolContext {
  if (typeof user === "string" && typeof access === "string") tokenActors.set(access, user);
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => user,
    getToken: () => access,
  } as unknown as ToolContext;
}
function structured(value: unknown): Record<string, unknown> {
  return (value as { structuredContent: Record<string, unknown> }).structuredContent;
}
const command = (locked = true, dryRun = false) => ({
  session_id: SESSION,
  locked,
  dry_run: dryRun,
});
const run = (locked = true, dryRun = false, ctx = context()) =>
  tool.handler(command(locked, dryRun), ctx);
const receipt = (locked = true) => ({ id: SESSION, host_id: HOST, joins_locked: locked });
function failure(value: unknown, code: string, outcome?: string) {
  expect(value).toMatchObject({ isError: true });
  const error = hostJoinLockErrorSchema.parse(structured(value).error);
  expect(error.code).toBe(code);
  if (outcome) expect(error.outcome).toBe(outcome);
  expect(Object.keys(structured(value))).toEqual(["error"]);
  expect(JSON.stringify(value)).not.toContain(PRIVATE);
}
function noFollowup() {
  expect(events.filter((event) => event.table !== "sessions")).toEqual([]);
  expect(boundary.notify).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  boundary.createClient.mockImplementation(fakeClient);
  boundary.notify.mockResolvedValue({ sent: 1, skipped: 0 });
  events = [];
  beforeUpdate = undefined;
  readReply = undefined;
  updateReply = undefined;
  updateThrows = false;
  sideEffectThrow = undefined;
  sideEffectError = undefined;
  roles.clear();
  tokenActors.clear();
  session = {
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
    visibility: "private",
    include_host: true,
  };
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  vi.mocked(console.warn).mockRestore();
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("canonical host join-lock acknowledgement and authority", () => {
  it.each([true, false])(
    "requires a matching affected row before lock=%s effects",
    async (locked) => {
      session!.joins_locked = !locked;
      const result = await run(locked);
      expect(result).not.toMatchObject({ isError: true });
      expect(hostJoinLockSchema.parse(structured(result).join_lock)).toEqual({
        session_id: SESSION,
        locked,
        receipt_basis: "affected_session_row",
        side_effects: "not_verified",
      });
      expect(session!.joins_locked).toBe(locked);
      const update = events.findIndex((event) => event.kind === "update");
      expect(events[update]).toMatchObject({
        table: "sessions",
        fields: ["id", "host_id", "joins_locked"],
        equals: [
          ["id", SESSION],
          ["host_id", HOST],
          ["joins_locked", !locked],
        ],
        payload: { joins_locked: locked },
      });
      expect(
        events
          .slice(0, update)
          .every((event) => event.table === "sessions" && event.kind === "read"),
      ).toBe(true);
      expect(events.slice(update + 1).map((event) => event.table)).toEqual([
        "session_chat_messages",
        "session_change_log",
        "session_participants",
        "store_audit_log",
      ]);
      expect(boundary.notify).toHaveBeenCalledWith(
        [PLAYER],
        expect.objectContaining({
          type: locked ? "session_locked" : "session_reopened",
          category: "session_reminder",
        }),
      );
    },
  );

  it("preserves genuine no-op and preview behavior without writes or side effects", async () => {
    const unchanged = await run(false, true);
    expect(structured(unchanged)).toEqual({
      join_lock: { session_id: SESSION, unchanged: true, locked: false },
    });
    const preview = await run(true, true);
    expect(structured(preview)).toEqual({
      join_lock: { dry_run: true, session_id: SESSION, would_set_locked: true },
    });
    expect(events.every((event) => event.kind === "read")).toBe(true);
    noFollowup();
  });

  it.each(["deleted", "owner_changed", "state_changed"])(
    "refuses a zero-row %s race before every side effect",
    async (change) => {
      beforeUpdate = () => {
        if (change === "deleted") session = null;
        else if (change === "owner_changed") session!.host_id = PLAYER;
        else session!.joins_locked = true;
      };
      failure(await run(), "conflict", "not_applied");
      noFollowup();
      expect(events.filter((event) => event.kind === "update")).toHaveLength(1);
      if (change === "owner_changed") expect(session!.joins_locked).toBe(false);
    },
  );

  it("keeps the actual non-host admin as actor while CAS retains the real host", async () => {
    roles.set(ADMIN, ["admin"]);
    const result = await run(true, false, context(ADMIN));
    expect(result).not.toMatchObject({ isError: true });
    expect(events.find((event) => event.kind === "update")?.equals).toContainEqual([
      "host_id",
      HOST,
    ]);
    expect(events.find((event) => event.table === "session_chat_messages")?.payload?.user_id).toBe(
      ADMIN,
    );
    expect(events.find((event) => event.table === "session_change_log")?.payload?.actor_id).toBe(
      ADMIN,
    );
    expect(events.find((event) => event.table === "store_audit_log")?.payload).toMatchObject({
      actor: ADMIN,
      after: { via: "mcp", locked: true, as_admin: true },
    });
  });

  it("denies an ordinary non-host through the actual admin guard", async () => {
    failure(await run(true, false, context(PLAYER)), "forbidden", "not_attempted");
    expect(events.every((event) => event.kind === "read")).toBe(true);
    noFollowup();
  });

  it.each([false, "true", 1, null])(
    "rejects an unauthenticated or malformed context %j before database access",
    async (authenticated) => {
      failure(
        await run(true, false, context(HOST, authenticated)),
        "unauthenticated",
        "not_attempted",
      );
      expect(boundary.createClient).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    },
  );

  it.each([undefined, null, 0, 1, "false"])(
    "never treats missing/malformed lock state %j as false",
    async (flag) => {
      session!.joins_locked = flag;
      failure(await run(false), "read_failed", "not_attempted");
      expect(events.every((event) => event.kind === "read")).toBe(true);
      noFollowup();
    },
  );

  it("validates boolean command fields in both adapter and canonical service", async () => {
    const malformed = { session_id: SESSION, locked: "true", dry_run: false };
    failure(
      await tool.handler(malformed as unknown as Parameters<typeof tool.handler>[0], context()),
      "invalid_input",
      "not_attempted",
    );
    expect(events).toEqual([]);
    const raw = await hostSetJoinLock(
      context(),
      malformed as unknown as Parameters<typeof hostSetJoinLock>[1],
    );
    expect(raw).toMatchObject({ ok: false, code: "invalid_input" });
    expect(events.every((event) => event.kind === "read")).toBe(true);
    noFollowup();
  });

  it.each([undefined, false, ""])(
    "rejects a malformed authority read error envelope %j before the mutation",
    async (error) => {
      readReply = { value: { data: session, error } };
      failure(await run(), "read_failed", "not_attempted");
      expect(events).toHaveLength(1);
      noFollowup();
    },
  );

  it("does not add a new eligibility rule to the existing lock operation", async () => {
    session!.status = "cancelled";
    expect(await run()).not.toMatchObject({ isError: true });
    expect(session!.joins_locked).toBe(true);
  });

  it("reports an acknowledgement lost after commit as unverified, with no follow-up writes", async () => {
    updateThrows = true;
    failure(await run(), "join_lock_unverified", "unverified");
    expect(session!.joins_locked).toBe(true);
    noFollowup();
  });

  it.each([
    undefined,
    null,
    {},
    { data: receipt(), error: undefined },
    { data: receipt(), error: false },
    { data: receipt(), error: "" },
    { data: receipt(), error: { message: PRIVATE } },
    { data: undefined, error: null },
    { data: [], error: null },
    { data: [receipt()], error: null },
    { data: { ...receipt(), id: OTHER_SESSION }, error: null },
    { data: { ...receipt(), host_id: PLAYER }, error: null },
    { data: { ...receipt(), joins_locked: false }, error: null },
    { data: { ...receipt(), joins_locked: "true" }, error: null },
    { data: { ...receipt(), private_detail: PRIVATE }, error: null },
    { data: { id: SESSION, joins_locked: true }, error: null },
  ])(
    "never manufactures a successful mutation from malformed acknowledgement %#",
    async (value) => {
      updateReply = { value };
      failure(await run(), "join_lock_unverified", "unverified");
      noFollowup();
    },
  );

  it.each(["session_chat_messages", "session_change_log"])(
    "retains the verified join setting when %s throws",
    async (table) => {
      sideEffectThrow = table;
      const result = await run();
      expect(result).not.toMatchObject({ isError: true });
      expect(structured(result).join_lock).toMatchObject({
        locked: true,
        side_effects: "not_verified",
      });
      expect(session!.joins_locked).toBe(true);
      expect(boundary.notify).not.toHaveBeenCalled();
      expect(events.find((event) => event.table === "store_audit_log")).toBeDefined();
      expect(JSON.stringify(result)).not.toContain(PRIVATE);
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(PRIVATE);
    },
  );

  it.each(["session_chat_messages", "session_change_log", "store_audit_log"])(
    "does not turn %s acknowledgement into a delivery claim",
    async (table) => {
      sideEffectError = table;
      const result = await run();
      expect(structured(result).join_lock).toMatchObject({
        locked: true,
        receipt_basis: "affected_session_row",
        side_effects: "not_verified",
      });
      expect(JSON.stringify(result)).not.toContain(PRIVATE);
    },
  );

  it.each([
    null,
    {},
    { session_id: SESSION, locked: true },
    {
      session_id: OTHER_SESSION,
      locked: true,
      receipt_basis: "affected_session_row",
      side_effects: "not_verified",
    },
    {
      session_id: SESSION,
      locked: false,
      receipt_basis: "affected_session_row",
      side_effects: "not_verified",
    },
    { session_id: SESSION, locked: true, receipt_basis: "input", side_effects: "not_verified" },
    {
      session_id: SESSION,
      locked: true,
      receipt_basis: "affected_session_row",
      side_effects: "delivered",
    },
    { session_id: SESSION, unchanged: true, locked: false },
    { dry_run: true, session_id: SESSION, would_set_locked: true },
  ])("rejects contradictory or unverified success output %#", (payload) => {
    failure(
      hostJoinLockResult(payload, hostJoinLockInputSchema.parse(command())),
      "join_lock_unverified",
      "unverified",
    );
  });
});

const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://host-lock-test.supabase.co/auth/v1";
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];
beforeAll(async () => {
  const keys = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in keys) || !("publicKey" in keys)) throw new Error("Expected test keys");
  signingKey = keys.privateKey;
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", keys.publicKey)),
    alg: "ES256",
    use: "sig",
    kid: "host-lock-test",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === ISSUER + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
      throw new Error("External network is disabled in host join-lock tests");
    }),
  );
});
async function signedToken(actor = HOST) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload =
    encode({ alg: "ES256", typ: "JWT", kid: "host-lock-test" }) +
    "." +
    encode({
      sub: actor,
      iss: ISSUER,
      aud: RESOURCE,
      client_id: "host-lock-test-client",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
    });
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    Buffer.from(payload),
  );
  const access = payload + "." + Buffer.from(signature).toString("base64url");
  tokenActors.set(access, actor);
  return access;
}
const sdk = createTanStackMcpHandler(
  defineMcp({
    name: "host-lock-contract-test",
    title: "Host join-lock contract test",
    version: "1.0.0",
    instructions: "Exercise the actual host join-lock contract.",
    metrics: false,
    auth: auth.oauth.issuer({
      issuer: ISSUER,
      resource: RESOURCE,
      acceptedAudiences: RESOURCE,
      requireOAuthClientClaim: true,
      jwksUri: ISSUER + "/.well-known/jwks.json",
    }),
    tools: wrapTools([tool]),
  }),
  { resourcePath: "/mcp" },
);
interface RpcReply {
  result?: {
    tools?: Array<{ name: string; outputSchema?: Record<string, unknown> }>;
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
  };
  error?: unknown;
}
async function sdkCall(method: string, params: unknown = {}, actor = HOST): Promise<RpcReply> {
  const response = await sdk({
    request: new Request(RESOURCE, {
      method: "POST",
      headers: {
        authorization: "Bearer " + (await signedToken(actor)),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  const raw = await response.text();
  expect(response.status, raw.slice(0, 300)).toBe(200);
  const payload =
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))
          ?.slice(5)
          .trim()
      : raw;
  return JSON.parse(payload ?? "null");
}
const sdkSet = (actor = HOST) =>
  sdkCall("tools/call", { name: tool.name, arguments: command() }, actor);

describe("actual signed SDK and shared telemetry wrapper", () => {
  it("advertises the strict concrete union output and applies the real handler", async () => {
    const listing = await sdkCall("tools/list");
    expect(listing.result?.tools).toHaveLength(1);
    expect(listing.result?.tools?.[0].outputSchema).toMatchObject({
      type: "object",
      required: ["join_lock"],
      properties: {
        join_lock: {
          anyOf: expect.arrayContaining([
            expect.objectContaining({
              type: "object",
              additionalProperties: false,
              required: expect.arrayContaining([
                "session_id",
                "locked",
                "receipt_basis",
                "side_effects",
              ]),
            }),
          ]),
        },
      },
    });
    const reply = await sdkSet();
    expect(reply.error).toBeUndefined();
    expect(reply.result?.isError).not.toBe(true);
    expect(hostJoinLockSchema.parse(reply.result?.structuredContent?.join_lock)).toMatchObject({
      locked: true,
      receipt_basis: "affected_session_row",
      side_effects: "not_verified",
    });
  });

  it("preserves unverified outcome through the real wrapper instead of a safe-retry failure", async () => {
    updateThrows = true;
    const reply = await sdkSet();
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.structuredContent).toMatchObject({
      error: {
        code: "join_lock_unverified",
        outcome: "unverified",
        trace_id: null,
        message: "The operation may already have taken effect. Its outcome could not be verified.",
      },
    });
    expect(JSON.stringify(reply)).not.toContain(PRIVATE);
    expect(JSON.stringify(reply)).toContain("Do not repeat the mutation");
    expect(session!.joins_locked).toBe(true);
    noFollowup();
  });

  it("returns a genuine conflict for zero affected rows, without success content", async () => {
    beforeUpdate = () => {
      session!.host_id = PLAYER;
    };
    const reply = await sdkSet();
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.structuredContent).toMatchObject({ error: { code: "conflict" } });
    expect(reply.result?.structuredContent).not.toHaveProperty("join_lock");
    expect(session!.joins_locked).toBe(false);
    noFollowup();
  });

  it("denies the actual signed non-host before mutation and preserves admin actor identity", async () => {
    expect((await sdkSet(PLAYER)).result?.isError).toBe(true);
    expect(events.every((event) => event.kind === "read")).toBe(true);
    roles.set(ADMIN, ["super_admin"]);
    const allowed = await sdkSet(ADMIN);
    expect(allowed.result?.isError).not.toBe(true);
    expect(events.find((event) => event.table === "store_audit_log")?.payload?.actor).toBe(ADMIN);
    expect(events.find((event) => event.kind === "update")?.equals).toContainEqual([
      "host_id",
      HOST,
    ]);
  });
});
