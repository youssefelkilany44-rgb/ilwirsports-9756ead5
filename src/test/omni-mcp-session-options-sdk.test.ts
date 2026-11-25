// @vitest-environment node
import Ajv from "ajv";
import { webcrypto } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auth, defineMcp, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import optionsTool from "@/lib/mcp/tools/host-session-options";
import { wrapTools } from "@/lib/mcp/_telemetry";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import {
  sessionOptionsErrorSchema,
  sessionOptionsSchema,
} from "@/lib/mcp/session-options-contracts.server";
import { lineupChoices } from "@/lib/session-create-guide";
import {
  createOptionsBoundary,
  OPTIONS_PRIVATE,
  optionSport,
  type OptionsControl,
} from "@/test/support/session-options-boundary";

const h = vi.hoisted(() => ({ createClient: vi.fn(), tokenActors: new Map<string, string>() }));
// Only the external client constructor is replaced. The real supabaseForUser
// factory forwards the SDK-verified token, and the actual scoped principal,
// telemetry wrapper, tool, counted reader and canonical helpers all execute.
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: h.createClient,
}));

const NAME = "host_session_options";
const RESOURCE = "https://ilwirsports.app/mcp";
const PROJECT = "https://session-options-test.supabase.co";
const ISSUER = PROJECT + "/auth/v1";
const JWKS = ISSUER + "/.well-known/jwks.json";
const CLIENT = "session-options-test-client";
const PUBLISHABLE_KEY = "public-test-key";
const CUSTOMER = "44444444-4444-4444-8444-444444444441";
const OTHER_CUSTOMER = "44444444-4444-4444-8444-444444444442";
const boundaries = new Map<string, ReturnType<typeof createOptionsBoundary>>();
const roleCalls: Array<{ actor: string; role: string }> = [];
const hostCalls: string[] = [];
const clientCalls: Array<{ actor: string; token: string }> = [];
let boundary: ReturnType<typeof createOptionsBoundary>;
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];
let constructorFailure = false;
const ajv = new Ajv({
  strict: true,
  allowUnionTypes: true,
  allErrors: true,
  validateFormats: false,
});
const constructorOptions = z
  .object({
    global: z.object({ headers: z.object({ Authorization: z.string() }).strict() }).strict(),
    auth: z
      .object({ persistSession: z.literal(false), autoRefreshToken: z.literal(false) })
      .strict(),
  })
  .strict();

function callerClient(url: unknown, key: unknown, options: unknown) {
  expect(url).toBe(PROJECT);
  expect(key).toBe(PUBLISHABLE_KEY);
  const checked = constructorOptions.parse(options);
  expect(checked.global.headers.Authorization.startsWith("Bearer ")).toBe(true);
  const access = checked.global.headers.Authorization.slice(7);
  const actor = h.tokenActors.get(access);
  if (!actor) throw new Error("Expected an issued isolated test bearer");
  clientCalls.push({ actor, token: access });
  if (constructorFailure) throw new Error(OPTIONS_PRIVATE);
  const database = boundaries.get(actor);
  if (!database) throw new Error("Unexpected test actor");
  const hostQuery = {
    select(columns: string) {
      expect(columns).toBe("id, host_id");
      return this;
    },
    eq(column: string, value: unknown) {
      expect([column, value]).toEqual(["host_id", actor]);
      return this;
    },
    limit(value: number) {
      expect(value).toBe(1);
      return this;
    },
    abortSignal(_signal: AbortSignal) {
      hostCalls.push(actor);
      return Promise.resolve({ data: [], error: null });
    },
  };
  return {
    rpc(name: string, args: Record<string, unknown>) {
      expect(name).toBe("has_role");
      expect(args._user_id).toBe(actor);
      if (typeof args._role !== "string") throw new Error("Expected a named role");
      roleCalls.push({ actor, role: args._role });
      const reply = Promise.resolve({ data: false, error: null });
      return Object.assign(reply, { abortSignal: (_signal: AbortSignal) => reply });
    },
    from(table: string) {
      if (table === "sports") return database.client.from("sports");
      expect(table).toBe("sessions");
      return hostQuery;
    },
  };
}

const catalog = buildOmniRegistry([optionsTool]);
const definition = defineMcp({
  name: "session-options-contract-test",
  title: "Session options contract test",
  version: "1.0.0",
  instructions: "Read-only isolated caller-visible session option checks.",
  metrics: false,
  tools: wrapTools([optionsTool]),
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: JWKS,
  }),
});
const scoped = createOmniScopedTransport(definition, catalog, {
  binding: { resource: RESOURCE, exclusiveClients: [CLIENT] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});

beforeAll(async () => {
  vi.stubEnv("SUPABASE_URL", PROJECT);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubGlobal("crypto", webcrypto);
  const keys = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in keys) || !("publicKey" in keys))
    throw new Error("Expected isolated signing keys");
  signingKey = keys.privateKey;
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", keys.publicKey)),
    kid: "session-options-key",
    alg: "ES256",
    use: "sig",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === JWKS) return Response.json({ keys: [jwk] });
      throw new Error("Unexpected network request in session options test");
    }),
  );
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.createClient.mockImplementation(callerClient);
  h.tokenActors.clear();
  boundaries.clear();
  boundary = createOptionsBoundary();
  boundaries.set(CUSTOMER, boundary);
  boundaries.set(OTHER_CUSTOMER, createOptionsBoundary());
  roleCalls.length = 0;
  hostCalls.length = 0;
  clientCalls.length = 0;
  constructorFailure = false;
});
afterEach(() => {
  for (const database of boundaries.values()) expect(database.writes).toEqual([]);
  const logs = JSON.stringify([
    ...vi.mocked(console.warn).mock.calls,
    ...vi.mocked(console.error).mock.calls,
  ]);
  expect(logs).not.toContain(OPTIONS_PRIVATE);
  for (const access of h.tokenActors.keys()) expect(logs).not.toContain(access);
  vi.mocked(console.warn).mockRestore();
  vi.mocked(console.error).mockRestore();
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function token(actor = CUSTOMER, extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input =
    encode({ alg: "ES256", typ: "JWT", kid: "session-options-key" }) +
    "." +
    encode({
      sub: actor,
      iss: ISSUER,
      aud: "authenticated",
      client_id: CLIENT,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
      ...extra,
    });
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    Buffer.from(input),
  );
  const access = input + "." + Buffer.from(signature).toString("base64url");
  h.tokenActors.set(access, actor);
  return access;
}
function request(access: string | undefined, method: string, params: unknown = {}) {
  return new Request(RESOURCE, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(access ? { authorization: "Bearer " + access } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}
const rpc = (access: string | undefined, method: string, params: unknown = {}) =>
  scoped.mcp({ request: request(access, method, params) });
const call = (access: string | undefined, args: unknown = {}) =>
  rpc(access, "tools/call", { name: NAME, arguments: args });
async function payload(response: Response): Promise<unknown> {
  const raw = await response.text();
  const event = raw.split(/\r?\n/).find((line) => line.startsWith("data:"));
  return JSON.parse(event ? event.slice(5).trim() : raw);
}
const toolResult = z.object({
  isError: z.boolean().optional(),
  structuredContent: z.unknown().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
});
const listing = z.object({
  result: z.object({
    tools: z.array(
      z.object({
        name: z.string(),
        inputSchema: z.record(z.unknown()),
        outputSchema: z.record(z.unknown()).optional(),
      }),
    ),
  }),
});
async function result(response: Response) {
  expect(response.status).toBe(200);
  return z.object({ result: toolResult }).parse(await payload(response)).result;
}
async function success(response: Response) {
  const reply = await result(response);
  expect(reply.isError).not.toBe(true);
  const options = z
    .object({ session_options: sessionOptionsSchema })
    .strict()
    .parse(reply.structuredContent).session_options;
  expect(JSON.stringify(reply)).not.toContain(OPTIONS_PRIVATE);
  const text = reply.content?.find((item) => item.type === "text")?.text;
  expect(typeof text).toBe("string");
  expect(JSON.parse(text!)).toEqual(options);
  return { reply, options };
}
async function safeFailure(response: Response, code: string) {
  const reply = await result(response);
  expect(reply.isError).toBe(true);
  const error = z
    .object({ error: sessionOptionsErrorSchema })
    .strict()
    .parse(reply.structuredContent).error;
  expect(error.code).toBe(code);
  expect(JSON.stringify(reply)).not.toContain(OPTIONS_PRIVATE);
  expect(reply.structuredContent).not.toHaveProperty("session_options");
  return error;
}

describe("real signed SDK session options", () => {
  it("retains customer onboarding visibility without host or staff eligibility and advertises concrete output", async () => {
    expect(catalog).toHaveLength(1);
    expect(catalog[0]).toMatchObject({
      name: NAME,
      domain: "customer",
      access: "customer",
      audience: ["customer"],
      read_only: true,
    });
    const access = await token();
    const tools = listing.parse(await payload(await rpc(access, "tools/list"))).result.tools;
    expect(tools.map((tool) => tool.name)).toEqual([NAME]);
    expect(tools[0].inputSchema).toMatchObject({
      type: "object",
      properties: { sport: { type: "string", maxLength: 60 } },
    });
    expect(tools[0].outputSchema).toMatchObject({
      type: "object",
      required: ["session_options"],
      properties: {
        session_options: {
          type: "object",
          additionalProperties: false,
          required: expect.arrayContaining(["sports", "lineup", "recurrence_note", "evidence"]),
          properties: {
            sports: {
              type: "array",
              maxItems: 1000,
              items: { type: "object", additionalProperties: false },
            },
          },
        },
      },
    });
    expect(roleCalls.length).toBeGreaterThan(0);
    expect(hostCalls).toEqual([CUSTOMER]);
    expect(boundary.reads).toEqual([]);
    const companion = await scoped.list({
      request: new Request("https://ilwirsports.app/.mcp/list-tools", {
        headers: { authorization: "Bearer " + access },
      }),
    });
    expect(companion.status).toBe(200);
    const companionTools = z
      .object({
        tools: z.array(z.object({ name: z.string(), outputSchema: z.record(z.unknown()) })),
      })
      .parse(await companion.json()).tools;
    expect(companionTools.map((tool) => tool.name)).toEqual([NAME]);
    expect(companionTools[0].outputSchema).toEqual(tools[0].outputSchema);
  });
  it("runs the actual caller client and counted reader for a customer with no host role", async () => {
    const access = await token();
    const { options, reply } = await success(await call(access));
    expect(options.evidence).toEqual({
      scope: "caller_visible_sports",
      complete: true,
      sports_count: 3,
      returned_count: 3,
      sport_filter: null,
    });
    expect(options.lineup).toEqual(lineupChoices());
    expect(boundary.reads).toHaveLength(1);
    expect(boundary.reads[0]).toMatchObject({
      columns: ["id", "name", "slug"],
      exact: true,
      limit: 1001,
    });
    expect(clientCalls).toEqual([{ actor: CUSTOMER, token: access }]);
    expect(roleCalls).toEqual([]);
    expect(hostCalls).toEqual([]);
    expect(JSON.stringify(reply)).not.toContain(access);
  });
  it("matches the advertised structural schema and rejects empty/extra/malformed output controls", async () => {
    const access = await token();
    const tools = listing.parse(await payload(await rpc(access, "tools/list"))).result.tools;
    const schema = tools[0].outputSchema;
    if (!schema) throw new Error("Expected a concrete session options schema");
    const { reply, options } = await success(await call(access));
    const validate = ajv.compile(schema);
    expect(validate(reply.structuredContent)).toBe(true);
    expect(validate({})).toBe(false);
    expect(validate({ session_options: { ...options, private_note: OPTIONS_PRIVATE } })).toBe(
      false,
    );
    expect(validate({ session_options: { ...options, sports: [{ name: "Futsal" }] } })).toBe(false);
    expect(
      validate({
        session_options: { ...options, evidence: { ...options.evidence, complete: false } },
      }),
    ).toBe(false);
  });
  it.each(["fUtSaL", "", " Futsal "])(
    "preserves filter behavior through the actual SDK: %j",
    async (sport) => {
      const { options } = await success(await call(await token(), { sport }));
      expect(options.evidence.sport_filter).toBe(sport || null);
      expect(options.evidence.sports_count).toBe(3);
      expect(options.sports.map((row) => row.name)).toEqual(
        sport === "fUtSaL" ? ["Futsal"] : sport === "" ? ["Badminton", "Football", "Futsal"] : [],
      );
    },
  );
  it("retains explicit null formats for inherited-key and nonconfigured names on the wire", async () => {
    boundary.state.rows = [
      optionSport(1, "constructor"),
      optionSport(2, "toString"),
      optionSport(3, "Padel"),
    ];
    const { options } = await success(await call(await token()));
    expect(options.sports).toHaveLength(3);
    expect(options.sports.every((row) => row.formats === null)).toBe(true);
  });
  it("distinguishes a complete empty caller-visible table from a failed read", async () => {
    boundary.state.rows = [];
    const access = await token();
    const { options } = await success(await call(access));
    expect(options.sports).toEqual([]);
    expect(options.evidence.sports_count).toBe(0);
    boundary.state.control = {
      response: { data: [], error: { message: OPTIONS_PRIVATE }, count: 0 },
    };
    await safeFailure(await call(access), "read_failed");
  });
  it.each([
    undefined,
    { data: [], error: undefined, count: 0 },
    { data: [], error: false, count: 0 },
    { data: [], count: 0 },
    { data: null, error: null, count: 0 },
    { data: [], error: null, count: null },
    { data: [], error: null, count: 1 },
  ])("refuses malformed counted sports evidence through the real wrapper: %j", async (response) => {
    boundary.state.control = { response };
    await safeFailure(await call(await token()), "read_incomplete");
    expect(boundary.reads).toHaveLength(1);
  });
  it.each([{ throws: true }, { cap: 1 }] satisfies OptionsControl[])(
    "sanitizes a throw or partial read %j",
    async (control) => {
      boundary.state.control = control;
      await safeFailure(
        await call(await token()),
        control.throws ? "read_failed" : "read_incomplete",
      );
    },
  );
  it("fails safely if the caller client cannot be constructed", async () => {
    constructorFailure = true;
    await safeFailure(await call(await token()), "read_failed");
    expect(boundary.reads).toEqual([]);
  });
  it("does not turn overflow into partial successful discovery", async () => {
    boundary.state.rows = Array.from({ length: 1001 }, (_, index) =>
      optionSport(index + 1, "Sport " + index),
    );
    await safeFailure(await call(await token()), "read_incomplete");
  });
  it.each([{ sport: null }, { sport: 4 }, { sport: [] }, { sport: "x".repeat(61) }])(
    "rejects invalid declared inputs before the sports client: %j",
    async (args) => {
      const reply = await result(await call(await token(), args));
      expect(reply.isError).toBe(true);
      expect(h.createClient).not.toHaveBeenCalled();
      expect(boundary.reads).toEqual([]);
    },
  );
  it("verifies signatures, issuer and expiry before any role/host/sports read", async () => {
    const valid = await token();
    const parts = valid.split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    for (const access of [
      undefined,
      "not-a-jwt",
      parts.join("."),
      await token(CUSTOMER, { exp: 1 }),
      await token(CUSTOMER, { iss: "https://wrong.example" }),
    ]) {
      const response = await call(access);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/Bearer/i);
      const raw = await response.text();
      expect(raw).not.toContain(OPTIONS_PRIVATE);
    }
    expect(h.createClient).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it("retains the resource-recipient barrier before all caller reads", async () => {
    const response = await call(await token(CUSTOMER, { resource: "https://other.example/mcp" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect(await payload(response)).toMatchObject({ error: "resource_binding_required" });
    expect(h.createClient).not.toHaveBeenCalled();
    expect(roleCalls).toEqual([]);
    expect(hostCalls).toEqual([]);
    expect(boundary.reads).toEqual([]);
  });
  it("keeps concurrent caller tokens and their readable rows separate", async () => {
    const other = boundaries.get(OTHER_CUSTOMER);
    if (!other) throw new Error("Expected the second isolated caller");
    other.state.rows = [optionSport(1, "Padel")];
    const [first, second] = await Promise.all([token(CUSTOMER), token(OTHER_CUSTOMER)]);
    const [a, b] = await Promise.all([call(first).then(success), call(second).then(success)]);
    expect(a.options.sports.map((row) => row.name)).toEqual(["Badminton", "Football", "Futsal"]);
    expect(b.options.sports).toEqual([{ name: "Padel", formats: null }]);
    expect(clientCalls).toEqual(
      expect.arrayContaining([
        { actor: CUSTOMER, token: first },
        { actor: OTHER_CUSTOMER, token: second },
      ]),
    );
    expect(clientCalls).toHaveLength(2);
    expect(boundary.reads).toHaveLength(1);
    expect(other.reads).toHaveLength(1);
  });
});

describe("actual handler direct trust-boundary guards", () => {
  const context = (overrides: Record<string, unknown> = {}): ToolContext =>
    ({
      isAuthenticated: () => true,
      getUserId: () => CUSTOMER,
      getToken: () => "unverified-direct-test-token",
      ...overrides,
    }) as unknown as ToolContext;
  it.each([
    { isAuthenticated: () => false },
    { isAuthenticated: () => 1 },
    { getUserId: () => undefined },
    { getUserId: () => " " },
    { getToken: () => undefined },
    { getToken: () => " " },
    {
      getToken: () => {
        throw new Error(OPTIONS_PRIVATE);
      },
    },
  ])(
    "refuses malformed or absent authentication without constructing a caller client: %j",
    async (overrides) => {
      const response = await optionsTool.handler({ sport: undefined }, context(overrides));
      expect(response).toMatchObject({
        isError: true,
        structuredContent: { error: { code: "unauthenticated" } },
      });
      expect(JSON.stringify(response)).not.toContain(OPTIONS_PRIVATE);
      expect(h.createClient).not.toHaveBeenCalled();
    },
  );
  it("refuses unknown direct-handler keys before a client is made", async () => {
    // ShapeOutput requires the optional key to exist for typed direct calls.
    // Keep the runtime extra field intact to challenge the handler's strict schema.
    const input = { sport: undefined, unknown: OPTIONS_PRIVATE };
    const response = await optionsTool.handler(input, context());
    expect(response).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "invalid_input" } },
    });
    expect(JSON.stringify(response)).not.toContain(OPTIONS_PRIVATE);
    expect(h.createClient).not.toHaveBeenCalled();
  });
});
