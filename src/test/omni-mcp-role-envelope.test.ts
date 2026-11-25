// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError } from "@/lib/mcp/tools/_admin";
import { requireStaff, guardStaffError, STAFF_ROLES, STORE_ROLES } from "@/lib/mcp/tools/_staff";
import { resolveVerifiedPrincipal } from "@/lib/mcp/domains/principal.server";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import { wrapTool } from "@/lib/mcp/_telemetry";

type Row = Record<string, unknown>;
type RoleInput = { _user_id: string; _role: string };
interface RpcQuery extends PromiseLike<unknown> {
  abortSignal(signal: AbortSignal): RpcQuery;
}
interface HostQuery extends PromiseLike<unknown> {
  select(columns: string): HostQuery;
  eq(column: string, value: unknown): HostQuery;
  limit(count: number): HostQuery;
  abortSignal(signal: AbortSignal): HostQuery;
}
const h = vi.hoisted(() => ({
  roles: [] as string[],
  roleOverrides: new Map<string, unknown>(),
  roleSequences: new Map<string, unknown[]>(),
  hostRows: [] as Row[],
  hostOverride: new Map<string, unknown>(),
  rpcCalls: [] as Array<{ name: string; input: RoleInput }>,
  hostReads: [] as Array<{
    columns: string;
    filters: Array<{ column: string; value: unknown }>;
    limit: number;
  }>,
  createClient: vi.fn(),
  entered: vi.fn(),
  protectedRead: vi.fn(),
  telemetry: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => h.createClient(...args),
}));

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const SESSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const PRIVATE = "PRIVATE_BACKEND_BODY Bearer synthetic-secret user@example.invalid";
const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://role-envelope-test.supabase.co/auth/v1";
const BAD_ERRORS = [undefined, false, "", 0] as const;
let key: webcrypto.CryptoKeyPair;

function valueOrThrow(value: unknown): unknown {
  if (value instanceof Error) throw value;
  return value;
}
function roleQuery(name: string, input: RoleInput): RpcQuery {
  h.rpcCalls.push({ name, input });
  const receipt = () => {
    if (name !== "has_role") throw new Error("Unexpected RPC in read-only role fixture");
    const sequence = h.roleSequences.get(input._role);
    if (sequence?.length) return valueOrThrow(sequence.shift());
    if (h.roleOverrides.has(input._role)) return valueOrThrow(h.roleOverrides.get(input._role));
    return { data: h.roles.includes(input._role), error: null };
  };
  const builder: RpcQuery = {
    abortSignal: (signal) => {
      expect(signal).toBeInstanceOf(AbortSignal);
      return builder;
    },
    then: (fulfilled, rejected) => Promise.resolve().then(receipt).then(fulfilled, rejected),
  };
  return builder;
}
function hostQuery(): HostQuery {
  let columns = "",
    limit = 0;
  const filters: Array<{ column: string; value: unknown }> = [];
  const receipt = () => {
    h.hostReads.push({ columns, filters: [...filters], limit });
    if (h.hostOverride.has("receipt")) return valueOrThrow(h.hostOverride.get("receipt"));
    if (columns !== "id, host_id" || limit !== 1)
      throw new Error("Unexpected host observation query");
    const data = h.hostRows
      .filter((row) => filters.every((filter) => row[filter.column] === filter.value))
      .slice(0, limit)
      .map((row) => ({ id: row.id, host_id: row.host_id }));
    return { data, error: null };
  };
  const builder: HostQuery = {
    select: (value) => {
      columns = value;
      return builder;
    },
    eq: (column, value) => {
      filters.push({ column, value });
      return builder;
    },
    limit: (value) => {
      limit = value;
      return builder;
    },
    abortSignal: (signal) => {
      expect(signal).toBeInstanceOf(AbortSignal);
      return builder;
    },
    then: (fulfilled, rejected) => Promise.resolve().then(receipt).then(fulfilled, rejected),
  };
  return builder;
}
function client() {
  return {
    rpc: roleQuery,
    from: (table: string) => {
      if (table === "sessions") return hostQuery();
      if (table === "mcp_tool_calls")
        return {
          insert: async (row: unknown) => {
            h.telemetry(row);
            return { data: null, error: null };
          },
        };
      throw new Error("No business data access in role fixture");
    },
  };
}
function context(
  user: unknown = USER,
  token: unknown = "synthetic-user-token",
  authenticated: unknown = true,
): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => user,
    getToken: () => token,
  } as unknown as ToolContext;
}
function record(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected an object response");
  return value as Row;
}
function success() {
  return {
    content: [{ type: "text" as const, text: "Synthetic authorized read." }],
    structuredContent: { authorized: true as const },
  };
}
const echo = wrapTool(
  defineTool({
    name: "echo",
    title: "Echo",
    description: "Synthetic lightweight read for canonical transport policy.",
    inputSchema: {},
    outputSchema: { authorized: z.literal(true) },
    annotations: { readOnlyHint: true },
    handler: () => {
      h.entered("echo");
      return success();
    },
  }),
);
const admin = wrapTool(
  defineTool({
    name: "admin_select",
    title: "Admin role fixture",
    description: "Synthetic read executing the real admin guard.",
    inputSchema: {},
    outputSchema: { authorized: z.literal(true) },
    annotations: { readOnlyHint: true },
    handler: async (_input, ctx) => {
      h.entered("admin_select");
      const guard = await requireAdmin(ctx);
      if (guard.ok !== true) return guardError(guard);
      h.protectedRead("admin_select", guard.userId);
      return success();
    },
  }),
);
const staff = wrapTool(
  defineTool({
    name: "store_list_orders",
    title: "Staff role fixture",
    description: "Synthetic read executing the real store staff guard.",
    inputSchema: {},
    outputSchema: { authorized: z.literal(true) },
    annotations: { readOnlyHint: true },
    handler: async (_input, ctx) => {
      h.entered("store_list_orders");
      const guard = await requireStaff(ctx, STORE_ROLES);
      if (guard.ok !== true) return guardStaffError(guard);
      h.protectedRead("store_list_orders", guard.userId);
      return success();
    },
  }),
);
const host = wrapTool(
  defineTool({
    name: "host_get_roster",
    title: "Host visibility fixture",
    description: "Synthetic handler for canonical host discovery policy; no roster is read.",
    inputSchema: {},
    outputSchema: { authorized: z.literal(true) },
    annotations: { readOnlyHint: true },
    handler: (_input, ctx) => {
      h.entered("host_get_roster");
      h.protectedRead("host_get_roster", ctx.getUserId());
      return success();
    },
  }),
);
const tools = [echo, admin, staff, host];
const server = defineMcp({
  name: "role-envelope-test",
  title: "Role envelope test",
  version: "1.0.0",
  metrics: false,
  instructions: "Synthetic signed transport only; no business operations.",
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: ISSUER + "/.well-known/jwks.json",
  }),
  tools,
});
// No injected principal resolver: every signed full-scope request executes the
// real resolver and actual guards against the simulated Supabase boundary.
const route = createOmniScopedTransport(server, buildOmniRegistry(tools), {
  binding: { resource: RESOURCE, exclusiveClients: [] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});
async function token(extra: Row = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input =
    encode({ alg: "ES256", kid: "role-envelope-key", typ: "JWT" }) +
    "." +
    encode({
      sub: USER,
      iss: ISSUER,
      aud: "authenticated",
      resource: RESOURCE,
      client_id: "synthetic-role-client",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
      ...extra,
    });
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    Buffer.from(input),
  );
  return input + "." + Buffer.from(signature).toString("base64url");
}
async function rpc(access: string, method: string, params: unknown = {}) {
  const response = await route.mcp({
    request: new Request(RESOURCE, {
      method: "POST",
      headers: {
        authorization: "Bearer " + access,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  // Drain the real SDK body before observing completed handler/telemetry work.
  const raw = await response.text();
  const data: unknown = JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
  return { status: response.status, headers: response.headers, body: record(data), raw };
}
function toolNames(value: Row): string[] {
  const rows = record(value.result).tools;
  if (!Array.isArray(rows)) throw new Error("Expected tools list");
  return rows
    .map((row) => {
      const name = record(row).name;
      if (typeof name !== "string") throw new Error("Expected tool name");
      return name;
    })
    .sort();
}
function safeUnavailable(response: Awaited<ReturnType<typeof rpc>>, access: string) {
  expect(response.status).toBe(503);
  expect(response.body).toMatchObject({ error: "principal_unavailable" });
  for (const privateValue of [PRIVATE, USER, access, "user@example.invalid"]) {
    expect(response.raw).not.toContain(privateValue);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(privateValue);
  }
  expect(h.entered).not.toHaveBeenCalled();
  expect(h.protectedRead).not.toHaveBeenCalled();
}

beforeAll(async () => {
  const generated = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  if (!("privateKey" in generated)) throw new Error("Expected signing key pair");
  key = generated;
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", key.publicKey)),
    alg: "ES256",
    use: "sig",
    kid: "role-envelope-key",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === ISSUER + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
      throw new Error("No external network allowed");
    }),
  );
});
beforeEach(() => {
  vi.clearAllMocks();
  h.createClient.mockReset().mockImplementation(client);
  h.roles = [];
  h.roleOverrides.clear();
  h.roleSequences.clear();
  h.hostRows = [];
  h.hostOverride.clear();
  h.rpcCalls = [];
  h.hostReads = [];
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-publishable-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-telemetry-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => vi.unstubAllGlobals());

describe("actual admin and staff guards require complete role receipts", () => {
  it.each(BAD_ERRORS)(
    "treats malformed error %j with either boolean as unavailable",
    async (error) => {
      h.roles = ["super_admin"];
      for (const data of [true, false]) {
        h.roleOverrides.set("admin", { data, error });
        h.rpcCalls = [];
        expect(await requireAdmin(context())).toMatchObject({
          ok: false,
          code: "role_check_failed",
        });
        expect(h.rpcCalls.map((call) => call.input._role)).toEqual(["admin"]);
        h.rpcCalls = [];
        expect(await requireStaff(context(), STORE_ROLES)).toMatchObject({
          ok: false,
          code: "role_check_failed",
        });
        expect(h.rpcCalls.map((call) => call.input._role)).toEqual(["admin"]);
      }
    },
  );
  it.each([
    { data: true },
    { data: false },
    undefined,
    null,
    new Error(PRIVATE),
    { data: true, error: { message: PRIVATE } },
  ])("rejects missing/error/thrown receipts safely: %j", async (receipt) => {
    h.roleOverrides.set("admin", receipt);
    for (const result of [await requireAdmin(context()), await requireStaff(context())]) {
      expect(result).toMatchObject({ ok: false, code: "role_check_failed" });
      expect(JSON.stringify(result)).not.toContain(PRIVATE);
    }
  });
  it.each([undefined, null, 0, 1, "true", "false", {}, []])(
    "retains explicit-boolean validation for data %j",
    async (data) => {
      h.roleOverrides.set("admin", { data, error: null });
      expect(await requireAdmin(context())).toMatchObject({ ok: false, code: "role_check_failed" });
      expect(await requireStaff(context())).toMatchObject({ ok: false, code: "role_check_failed" });
    },
  );
  it("retains genuine negative decisions and their existing role sets", async () => {
    expect(await requireAdmin(context())).toMatchObject({ ok: false, code: "forbidden" });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual(["admin", "super_admin"]);
    h.rpcCalls = [];
    expect(await requireStaff(context(), STORE_ROLES)).toMatchObject({
      ok: false,
      code: "forbidden",
    });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual([...STORE_ROLES]);
  });
  it("retains first-positive guard ordering and does not add RPCs", async () => {
    h.roles = ["admin"];
    h.roleOverrides.set("super_admin", { data: true, error: false });
    expect(await requireAdmin(context())).toEqual({ ok: true, userId: USER });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual(["admin"]);
    h.rpcCalls = [];
    h.roleOverrides.clear();
    h.roles = ["super_admin"];
    expect(await requireAdmin(context())).toEqual({ ok: true, userId: USER });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual(["admin", "super_admin"]);
    h.rpcCalls = [];
    h.roles = ["moderator", "super_admin"];
    expect(await requireStaff(context(), ["moderator", "admin", "super_admin"])).toEqual({
      ok: true,
      userId: USER,
      role: "moderator",
    });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual(["moderator"]);
  });
  it("retains unauthenticated refusal before any client or role read", async () => {
    for (const ctx of [
      context(USER, "token", false),
      context(null),
      context(" "),
      context(USER, null),
      context(USER, ""),
    ]) {
      expect(await requireAdmin(ctx)).toMatchObject({ ok: false, code: "unauthenticated" });
      expect(await requireStaff(ctx)).toMatchObject({ ok: false, code: "unauthenticated" });
    }
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.rpcCalls).toEqual([]);
  });
});

describe("actual verified principal requires a complete role and host snapshot", () => {
  it.each(BAD_ERRORS)("rejects malformed role error %j for both true and false", async (error) => {
    for (const data of [true, false]) {
      h.roleOverrides.set("admin", { data, error });
      await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
        "role resolution unavailable",
      );
    }
  });
  it.each(BAD_ERRORS)(
    "rejects malformed host error %j for empty and nonempty results",
    async (error) => {
      for (const data of [[], [{ id: SESSION, host_id: USER }]]) {
        h.hostOverride.set("receipt", { data, error });
        await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
          "host resolution unavailable",
        );
      }
    },
  );
  it("requires all five role receipts even after a valid positive role", async () => {
    h.roles = ["admin"];
    h.roleOverrides.set("super_admin", { data: false });
    await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
      "role resolution unavailable",
    );
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual([...STAFF_ROLES]);
    expect(new Set(h.rpcCalls.map((call) => call.input._role)).size).toBe(STAFF_ROLES.length);
  });
  it.each([undefined, null, 1, "true", {}, []])(
    "retains strict role boolean checks: %j",
    async (data) => {
      h.roleOverrides.set("admin", { data, error: null });
      await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
        "role resolution unavailable",
      );
    },
  );
  it.each([
    { data: [] },
    { data: [{ id: SESSION, host_id: USER }] },
    { data: null, error: null },
    { data: [{}], error: null },
    new Error(PRIVATE),
  ])("retains unavailable host evidence: %j", async (receipt) => {
    h.hostOverride.set("receipt", receipt);
    await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
      "host resolution unavailable",
    );
  });
  it("retains genuine false, true and multiple-role results with one query per role", async () => {
    expect(await resolveVerifiedPrincipal(context(), true)).toEqual({
      authenticated: true,
      staffRole: null,
      staffRoles: [],
      isHost: false,
    });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual([...STAFF_ROLES]);
    expect(h.hostReads).toEqual([
      { columns: "id, host_id", filters: [{ column: "host_id", value: USER }], limit: 1 },
    ]);
    h.rpcCalls = [];
    h.hostReads = [];
    h.roles = ["super_admin", "store_manager"];
    h.hostRows = [{ id: SESSION, host_id: USER }];
    expect(await resolveVerifiedPrincipal(context(), true)).toEqual({
      authenticated: true,
      staffRole: "super_admin",
      staffRoles: ["super_admin", "store_manager"],
      isHost: true,
    });
    expect(h.rpcCalls.map((call) => call.input._role)).toEqual([...STAFF_ROLES]);
    expect(h.rpcCalls.every((call) => call.input._user_id === USER)).toBe(true);
    expect(h.hostReads).toHaveLength(1);
  });
  it("keeps lightweight resolution independent of role and host reads", async () => {
    h.roleOverrides.set("admin", { data: true, error: false });
    h.hostOverride.set("receipt", { data: [{ id: SESSION, host_id: USER }] });
    expect(await resolveVerifiedPrincipal(context(), false)).toEqual({
      authenticated: true,
      staffRole: null,
      staffRoles: [],
      isHost: false,
    });
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.rpcCalls).toEqual([]);
    expect(h.hostReads).toEqual([]);
  });
});

describe("signed SDK discovery and calls use the actual principal and guards", () => {
  it.each(BAD_ERRORS)("does not list or invoke from malformed role error %j", async (error) => {
    const access = await token();
    for (const data of [true, false]) {
      h.roleOverrides.set("admin", { data, error });
      safeUnavailable(await rpc(access, "tools/list"), access);
      safeUnavailable(
        await rpc(access, "tools/call", { name: "admin_select", arguments: {} }),
        access,
      );
    }
  });
  it.each(BAD_ERRORS)("does not list or invoke from malformed host error %j", async (error) => {
    const access = await token();
    for (const data of [[], [{ id: SESSION, host_id: USER }]]) {
      h.hostOverride.set("receipt", { data, error });
      safeUnavailable(await rpc(access, "tools/list"), access);
      safeUnavailable(
        await rpc(access, "tools/call", { name: "host_get_roster", arguments: {} }),
        access,
      );
    }
  });
  it("does not reinterpret absent error properties as verified negative evidence", async () => {
    const access = await token();
    h.roleOverrides.set("admin", { data: false });
    safeUnavailable(await rpc(access, "tools/list"), access);
    safeUnavailable(
      await rpc(access, "tools/call", { name: "store_list_orders", arguments: {} }),
      access,
    );
    h.roleOverrides.clear();
    h.hostOverride.set("receipt", { data: [] });
    safeUnavailable(await rpc(access, "tools/list"), access);
    safeUnavailable(
      await rpc(access, "tools/call", { name: "host_get_roster", arguments: {} }),
      access,
    );
  });
  it("retains valid negative visibility and blocks known hidden names", async () => {
    const access = await token();
    const listed = await rpc(access, "tools/list");
    expect(listed.status).toBe(200);
    expect(toolNames(listed.body)).toEqual(["echo"]);
    expect(h.rpcCalls).toHaveLength(STAFF_ROLES.length);
    expect(h.hostReads).toHaveLength(1);
    const denied = await rpc(access, "tools/call", { name: "admin_select", arguments: {} });
    expect(denied.raw).toMatch(/error|not found/i);
    expect(h.entered).not.toHaveBeenCalled();
    expect(h.protectedRead).not.toHaveBeenCalled();
  });
  it.each([
    {
      roles: ["admin"],
      isHost: false,
      names: ["admin_select", "echo", "host_get_roster", "store_list_orders"],
      call: "admin_select",
    },
    {
      roles: ["super_admin"],
      isHost: false,
      names: ["admin_select", "echo", "host_get_roster", "store_list_orders"],
      call: "admin_select",
    },
    {
      roles: ["store_manager"],
      isHost: false,
      names: ["echo", "store_list_orders"],
      call: "store_list_orders",
    },
    { roles: [], isHost: true, names: ["echo", "host_get_roster"], call: "host_get_roster" },
  ])(
    "retains valid-null positive visibility for $call/$roles",
    async ({ roles, isHost, names, call }) => {
      h.roles = roles;
      h.hostRows = isHost ? [{ id: SESSION, host_id: USER }] : [];
      const access = await token();
      const listed = await rpc(access, "tools/list");
      expect(listed.status).toBe(200);
      expect(toolNames(listed.body)).toEqual(names);
      expect(h.rpcCalls).toHaveLength(STAFF_ROLES.length);
      expect(h.hostReads).toHaveLength(1);
      const called = await rpc(access, "tools/call", { name: call, arguments: {} });
      expect(called.body).not.toHaveProperty("error");
      expect(record(called.body.result).isError).not.toBe(true);
      expect(record(record(called.body.result).structuredContent)).toEqual({ authorized: true });
      expect(h.protectedRead).toHaveBeenCalledTimes(1);
      expect(h.protectedRead).toHaveBeenCalledWith(call, USER);
      expect(h.telemetry).toHaveBeenCalledTimes(1);
      expect(
        h.createClient.mock.calls.some((args) => JSON.stringify(args).includes("Bearer " + access)),
      ).toBe(true);
    },
  );
  it.each(["admin_select", "store_list_orders"])(
    "rechecks the actual %s guard after a valid principal snapshot",
    async (name) => {
      h.roles = ["admin"];
      h.roleSequences.set("admin", [
        { data: true, error: null },
        { data: true, error: false },
      ]);
      const access = await token();
      const response = await rpc(access, "tools/call", { name, arguments: {} });
      expect(response.body).not.toHaveProperty("error");
      const result = record(response.body.result);
      expect(result.isError).toBe(true);
      expect(record(record(result.structuredContent).error).code).toBe("role_check_failed");
      expect(h.entered).toHaveBeenCalledTimes(1);
      expect(h.entered).toHaveBeenCalledWith(name);
      expect(h.protectedRead).not.toHaveBeenCalled();
      expect(h.rpcCalls.filter((call) => call.input._role === "admin")).toHaveLength(2);
      expect(h.telemetry).toHaveBeenCalledTimes(1);
      expect(response.raw).not.toContain(PRIVATE);
    },
  );
  it("keeps lightweight echo available without granting roles during a malformed role outage", async () => {
    h.roleOverrides.set("admin", { data: true, error: false });
    h.hostOverride.set("receipt", { data: [{ id: SESSION, host_id: USER }] });
    const response = await rpc(await token(), "tools/call", { name: "echo", arguments: {} });
    expect(response.body).not.toHaveProperty("error");
    expect(record(response.body.result).isError).not.toBe(true);
    expect(h.entered).toHaveBeenCalledTimes(1);
    expect(h.entered).toHaveBeenCalledWith("echo");
    expect(h.rpcCalls).toEqual([]);
    expect(h.hostReads).toEqual([]);
  });
  it("retains signed resource binding before database scope or protected handlers", async () => {
    h.roles = ["admin"];
    const response = await rpc(
      await token({ resource: "https://other.invalid/mcp" }),
      "tools/list",
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.entered).not.toHaveBeenCalled();
  });
});
