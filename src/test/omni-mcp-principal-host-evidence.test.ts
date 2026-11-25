// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveVerifiedPrincipal } from "@/lib/mcp/domains/principal.server";
import { STAFF_ROLES } from "@/lib/mcp/tools/_staff";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import { wrapTool } from "@/lib/mcp/_telemetry";

type Row = Record<string, unknown>;
type Filter = { column: string; value: unknown };
interface HostQuery {
  select(columns: string, options?: unknown): HostQuery;
  eq(column: string, value: unknown): HostQuery;
  limit(count: number): HostQuery;
  abortSignal(signal: AbortSignal): Promise<unknown>;
}
const h = vi.hoisted(() => ({
  createClient: vi.fn(),
  rows: [] as Row[],
  overrides: new Map<string, unknown>(),
  roles: [] as string[],
  entered: vi.fn(),
  roleReads: [] as Array<{ name: string; input: { _user_id: string; _role: string } }>,
  hostReads: [] as Array<{ columns: string; options: unknown; filters: Filter[]; limit: number }>,
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => h.createClient(...args),
}));

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OTHER_USER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
const SESSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const OTHER_SESSION = "dddddddd-dddd-4ddd-8ddd-ddddddddddd4";
const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://host-principal-test.supabase.co/auth/v1";
const PRIVATE = "PRIVATE_BACKEND_BODY user@example.invalid";
const invalidRows = [
  { label: "invalid session UUID", rows: [{ id: "not-a-uuid", host_id: USER }] },
  { label: "blank session UUID", rows: [{ id: " ", host_id: USER }] },
  { label: "session UUID with a trailing newline", rows: [{ id: SESSION + "\n", host_id: USER }] },
  { label: "missing session UUID", rows: [{ host_id: USER }] },
  { label: "missing host identity", rows: [{ id: SESSION }] },
  { label: "null host identity", rows: [{ id: SESSION, host_id: null }] },
  { label: "malformed host UUID", rows: [{ id: SESSION, host_id: "not-a-uuid" }] },
  {
    label: "another actor's session",
    rows: [{ id: SESSION, host_id: OTHER_USER, private_detail: PRIVATE }],
  },
  {
    label: "more than the requested row limit",
    rows: [
      { id: SESSION, host_id: USER },
      { id: OTHER_SESSION, host_id: USER },
    ],
  },
  {
    label: "duplicate rows beyond the requested limit",
    rows: [
      { id: SESSION, host_id: USER },
      { id: SESSION, host_id: USER },
    ],
  },
  { label: "array in place of a row", rows: [[]] },
  { label: "null row", rows: [null] },
  { label: "primitive row", rows: ["not-a-row"] },
  { label: "a missing element in a sparse result", rows: new Array<unknown>(1) },
];
let key: webcrypto.CryptoKeyPair;

function hostQuery(): HostQuery {
  let columns = "",
    options: unknown,
    limit = 0;
  const filters: Filter[] = [];
  const query: HostQuery = {
    select: (value, opts) => {
      columns = value;
      options = opts;
      return query;
    },
    eq: (column, value) => {
      filters.push({ column, value });
      return query;
    },
    limit: (value) => {
      limit = value;
      return query;
    },
    abortSignal: async (signal) => {
      expect(signal).toBeInstanceOf(AbortSignal);
      h.hostReads.push({ columns, options, filters: [...filters], limit });
      if (h.overrides.has("receipt")) return h.overrides.get("receipt");
      const rows = h.rows
        .filter((row) =>
          filters.every((filter) => {
            const actual = row[filter.column],
              expected = filter.value;
            return typeof actual === "string" && typeof expected === "string"
              ? actual.toLowerCase() === expected.toLowerCase()
              : actual === expected;
          }),
        )
        .slice(0, limit);
      return {
        data: rows.map((row) =>
          Object.fromEntries(
            columns
              .split(",")
              .map((column) => column.trim())
              .filter((column) => Object.hasOwn(row, column))
              .map((column) => [column, row[column]]),
          ),
        ),
        error: null,
        count: null,
      };
    },
  };
  return query;
}
function client() {
  return {
    from: (table: string) => {
      if (table === "sessions") return hostQuery();
      if (table === "mcp_tool_calls") return { insert: async () => ({ data: null, error: null }) };
      throw new Error("No business read in principal fixture");
    },
    rpc: (name: string, input: { _user_id: string; _role: string }) => {
      h.roleReads.push({ name, input });
      return {
        abortSignal: async (signal: AbortSignal) => {
          expect(signal).toBeInstanceOf(AbortSignal);
          if (name !== "has_role") throw new Error("Unexpected RPC");
          return { data: h.roles.includes(input._role), error: null };
        },
      };
    },
  };
}
function context(user = USER): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => user,
    getToken: () => "synthetic-token",
  } as unknown as ToolContext;
}
function record(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected object response");
  return value as Row;
}
const echo = wrapTool(
  defineTool({
    name: "echo",
    title: "Echo",
    description: "Synthetic public read.",
    inputSchema: {},
    outputSchema: { ok: z.literal(true) },
    annotations: { readOnlyHint: true },
    handler: () => ({
      content: [{ type: "text" as const, text: "Synthetic echo" }],
      structuredContent: { ok: true as const },
    }),
  }),
);
const host = wrapTool(
  defineTool({
    name: "host_get_roster",
    title: "Host visibility fixture",
    description: "Synthetic discovery fixture; no roster or session operation.",
    inputSchema: {},
    outputSchema: { ok: z.literal(true) },
    annotations: { readOnlyHint: true },
    handler: (_input, ctx) => {
      h.entered(ctx.getUserId());
      return {
        content: [{ type: "text" as const, text: "Synthetic host read" }],
        structuredContent: { ok: true as const },
      };
    },
  }),
);
const server = defineMcp({
  name: "host-principal-evidence",
  title: "Host principal evidence",
  version: "1.0.0",
  metrics: false,
  instructions: "Synthetic signed transport; no business operations.",
  tools: [echo, host],
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: ISSUER + "/.well-known/jwks.json",
  }),
});
// Use the default real resolver. Only DB/JWKS boundaries are simulated.
const route = createOmniScopedTransport(server, buildOmniRegistry([echo, host]), {
  binding: { resource: RESOURCE, exclusiveClients: [] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});
async function token(user = USER) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input =
    encode({ alg: "ES256", kid: "host-principal-key", typ: "JWT" }) +
    "." +
    encode({
      sub: user,
      iss: ISSUER,
      aud: "authenticated",
      resource: RESOURCE,
      client_id: "synthetic-host-client",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
    });
  const signed = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    Buffer.from(input),
  );
  return input + "." + Buffer.from(signed).toString("base64url");
}
async function rpc(access: string, method = "tools/list", params: unknown = {}) {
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
  const raw = await response.text();
  const parsed: unknown = JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
  return { status: response.status, body: record(parsed), raw };
}
function names(body: Row) {
  const tools = record(body.result).tools;
  if (!Array.isArray(tools)) throw new Error("Expected tools array");
  return tools.map((tool) => record(tool).name).sort();
}
function unchangedSnapshotQueries(actor = USER) {
  expect(h.roleReads.map((read) => read.input._role)).toEqual([...STAFF_ROLES]);
  expect(h.roleReads.every((read) => read.input._user_id === actor)).toBe(true);
  expect(h.hostReads).toEqual([
    {
      columns: "id, host_id",
      options: undefined,
      filters: [{ column: "host_id", value: actor }],
      limit: 1,
    },
  ]);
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
    kid: "host-principal-key",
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
  h.rows = [];
  h.roles = [];
  h.overrides.clear();
  h.roleReads = [];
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

describe("actual principal requires bounded actor-bound host evidence", () => {
  it.each(invalidRows)("rejects $label", async ({ rows }) => {
    h.overrides.set("receipt", { data: rows, error: null });
    await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
      /^host resolution unavailable$/,
    );
    unchangedSnapshotQueries();
  });
  it("keeps explicit successful empty evidence false without requiring an exact count", async () => {
    expect(await resolveVerifiedPrincipal(context(), true)).toEqual({
      authenticated: true,
      staffRole: null,
      staffRoles: [],
      isHost: false,
    });
    unchangedSnapshotQueries();
  });
  it("accepts a mixed-case UUID row bound to the verified actor and preserves all roles", async () => {
    const actor = USER.toUpperCase();
    h.roles = ["store_manager", "admin"];
    h.rows = [
      { id: SESSION.toUpperCase(), host_id: USER.replace(/^aaaa/, "AaAa") },
      { id: OTHER_SESSION, host_id: OTHER_USER },
    ];
    expect(await resolveVerifiedPrincipal(context(actor), true)).toEqual({
      authenticated: true,
      staffRole: "admin",
      staffRoles: ["admin", "store_manager"],
      isHost: true,
    });
    unchangedSnapshotQueries(actor);
  });
  it.each([undefined, false, "", 0])(
    "retains explicit-null error validation despite valid row data: %j",
    async (error) => {
      h.overrides.set("receipt", { data: [{ id: SESSION, host_id: USER }], error });
      await expect(resolveVerifiedPrincipal(context(), true)).rejects.toThrow(
        /^host resolution unavailable$/,
      );
    },
  );
  it("does not add host or role reads to lightweight resolution", async () => {
    h.overrides.set("receipt", { data: [{ id: SESSION, host_id: OTHER_USER }], error: null });
    expect(await resolveVerifiedPrincipal(context(), false)).toEqual({
      authenticated: true,
      staffRole: null,
      staffRoles: [],
      isHost: false,
    });
    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.hostReads).toEqual([]);
    expect(h.roleReads).toEqual([]);
  });
});

describe("signed default-principal transport does not publish guessed host authority", () => {
  it.each(invalidRows)("returns safe unavailable discovery for $label", async ({ rows }) => {
    h.overrides.set("receipt", { data: rows, error: null });
    const access = await token();
    const response = await rpc(access);
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ error: "principal_unavailable" });
    expect(response.body).not.toHaveProperty("result");
    for (const value of ["host_get_roster", PRIVATE, USER, OTHER_USER, access])
      expect(response.raw).not.toContain(value);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(PRIVATE);
    expect(h.entered).not.toHaveBeenCalled();
    unchangedSnapshotQueries();
  });
  it("keeps a genuinely absent host relation hidden", async () => {
    const response = await rpc(await token());
    expect(response.status).toBe(200);
    expect(names(response.body)).toEqual(["echo"]);
    unchangedSnapshotQueries();
  });
  it("advertises host tools only after the mixed-case row is bound to the signed actor", async () => {
    const actor = USER.toUpperCase();
    h.rows = [
      {
        id: SESSION.toUpperCase(),
        host_id: USER.replace(/^aaaa/, "AaAa"),
        private_detail: PRIVATE,
      },
    ];
    const response = await rpc(await token(actor));
    expect(response.status).toBe(200);
    expect(names(response.body)).toEqual(["echo", "host_get_roster"]);
    expect(response.raw).not.toContain(PRIVATE);
    unchangedSnapshotQueries(actor);
  });
  it("does not invoke a known host tool with another actor's row", async () => {
    h.overrides.set("receipt", { data: [{ id: SESSION, host_id: OTHER_USER }], error: null });
    const response = await rpc(await token(), "tools/call", {
      name: "host_get_roster",
      arguments: {},
    });
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ error: "principal_unavailable" });
    expect(h.entered).not.toHaveBeenCalled();
  });
});
