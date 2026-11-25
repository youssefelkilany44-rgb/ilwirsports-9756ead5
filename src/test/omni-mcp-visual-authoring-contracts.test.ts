// @vitest-environment node
import Ajv from "ajv";
import { webcrypto } from "node:crypto";
import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import authoringTool from "@/lib/mcp/tools/store-list-section-types";
import { wrapTools } from "@/lib/mcp/_telemetry";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import {
  VISUAL_AUTHORING_OUTPUT_BYTES,
  visualAuthoringSchema,
} from "@/lib/mcp/visual-authoring-contracts.server";
import {
  blockKinds,
  sectionKinds,
  visualDocumentSchema,
  visualNodeSchema,
} from "@/lib/store/visual-page";

const h = vi.hoisted(() => ({
  createClient: vi.fn(),
  tokenActors: new Map<string, string>(),
  roles: new Map<string, readonly string[]>(),
}));
// Replace only the external constructor. The real user-client factory,
// requireAdmin, OAuth verifier, principal, scoped transport, telemetry wrapper,
// canonical schemas, metadata producer and serialization all execute.
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: h.createClient,
}));

const NAME = "store_list_section_types";
const RESOURCE = "https://ilwirsports.app/mcp";
const PROJECT = "https://visual-authoring-tests.supabase.co";
const ISSUER = PROJECT + "/auth/v1";
const JWKS = ISSUER + "/.well-known/jwks.json";
const CLIENT = "visual-authoring-test-client";
const PUBLIC_KEY = "visual-authoring-public-test-key";
const ADMIN = "66666666-6666-4666-8666-666666666661";
const SUPER_ADMIN = "66666666-6666-4666-8666-666666666662";
const MANAGER = "66666666-6666-4666-8666-666666666663";
const CUSTOMER = "66666666-6666-4666-8666-666666666664";
const MODERATOR = "66666666-6666-4666-8666-666666666665";
const TOURNAMENT_MANAGER = "66666666-6666-4666-8666-666666666666";
const PRIVATE = "VISUAL_AUTHORING_PRIVATE_BACKEND_SENTINEL";
const clientCalls: Array<{ actor: string; phase: "principal" | "guard" }> = [];
const roleCalls: Array<{ actor: string; role: string; phase: "principal" | "guard" }> = [];
const hostCalls: Array<{ actor: string; phase: "principal" | "guard" }> = [];
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];
let requestClientOffset = 0;
let revokeBeforeGuard = false;
let principalFailure = false;
let guardReply: "valid" | "missing_error" | "false_error" | "provider_error" = "valid";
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
  expect(key).toBe(PUBLIC_KEY);
  const header = constructorOptions.parse(options).global.headers.Authorization;
  expect(header.startsWith("Bearer ")).toBe(true);
  const actor = h.tokenActors.get(header.slice(7));
  if (!actor) throw new Error("Expected an issued test bearer forwarded by the real factory");
  const phase = clientCalls.length === requestClientOffset ? "principal" : "guard";
  clientCalls.push({ actor, phase });
  if (phase === "guard" && revokeBeforeGuard) h.roles.set(actor, []);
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
      return Promise.resolve({ data: [], error: null });
    },
  };
  return {
    rpc(name: string, args: Record<string, unknown>) {
      expect(name).toBe("has_role");
      expect(args._user_id).toBe(actor);
      if (typeof args._role !== "string") throw new Error("Expected a named role");
      expect([
        "admin",
        "super_admin",
        "moderator",
        "store_manager",
        "tournament_manager",
      ]).toContain(args._role);
      roleCalls.push({ actor, role: args._role, phase });
      const allowed = h.roles.get(actor)?.includes(args._role) === true;
      let value: unknown = { data: allowed, error: null };
      if (phase === "principal" && principalFailure)
        value = { data: null, error: { message: PRIVATE } };
      if (phase === "guard" && guardReply === "missing_error") value = { data: allowed };
      if (phase === "guard" && guardReply === "false_error")
        value = { data: allowed, error: false };
      if (phase === "guard" && guardReply === "provider_error")
        value = { data: null, error: { message: PRIVATE } };
      const reply = Promise.resolve(value);
      return Object.assign(reply, { abortSignal: (_signal: AbortSignal) => reply });
    },
    from(table: string) {
      // Only the existing principal's bounded host lookup is permitted.
      expect(phase).toBe("principal");
      expect(table).toBe("sessions");
      hostCalls.push({ actor, phase });
      return hostQuery;
    },
  };
}

const catalog = buildOmniRegistry([authoringTool]);
const definition = defineMcp({
  name: "visual-authoring-contract-test",
  title: "Visual authoring metadata contract test",
  version: "1.0.0",
  instructions: "Read-only canonical visual authoring metadata checks.",
  metrics: false,
  tools: wrapTools([authoringTool]),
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
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", PUBLIC_KEY);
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
    kid: "visual-authoring-key",
    alg: "ES256",
    use: "sig",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === JWKS) return Response.json({ keys: [jwk] });
      throw new Error("Unexpected external request in visual authoring test");
    }),
  );
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.createClient.mockImplementation(callerClient);
  h.tokenActors.clear();
  h.roles.clear();
  h.roles.set(ADMIN, ["admin"]);
  h.roles.set(SUPER_ADMIN, ["super_admin"]);
  h.roles.set(MANAGER, ["store_manager"]);
  h.roles.set(MODERATOR, ["moderator"]);
  h.roles.set(TOURNAMENT_MANAGER, ["tournament_manager"]);
  clientCalls.length = 0;
  roleCalls.length = 0;
  hostCalls.length = 0;
  requestClientOffset = 0;
  revokeBeforeGuard = false;
  principalFailure = false;
  guardReply = "valid";
});
afterEach(() => {
  expect(hostCalls.every((entry) => entry.phase === "principal")).toBe(true);
  const logs = JSON.stringify([
    ...vi.mocked(console.warn).mock.calls,
    ...vi.mocked(console.error).mock.calls,
  ]);
  expect(logs).not.toContain(PRIVATE);
  for (const access of h.tokenActors.keys()) expect(logs).not.toContain(access);
  vi.mocked(console.warn).mockRestore();
  vi.mocked(console.error).mockRestore();
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function token(actor: string, extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input =
    encode({ alg: "ES256", typ: "JWT", kid: "visual-authoring-key" }) +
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
function rpc(access: string | undefined, method: string, params: unknown = {}) {
  requestClientOffset = clientCalls.length;
  return scoped.mcp({
    request: new Request(RESOURCE, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...(access ? { authorization: "Bearer " + access } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
}
const call = (access: string | undefined) =>
  rpc(access, "tools/call", { name: NAME, arguments: {} });
function companion(access: string) {
  requestClientOffset = clientCalls.length;
  return scoped.list({
    request: new Request("https://ilwirsports.app/.mcp/list-tools", {
      headers: { authorization: "Bearer " + access },
    }),
  });
}
async function payload(response: Response): Promise<unknown> {
  const raw = await response.text();
  const event = raw.split(/\r?\n/).find((line) => line.startsWith("data:"));
  return JSON.parse(event ? event.slice(5).trim() : raw);
}
const listedTool = z.object({ name: z.string(), outputSchema: z.record(z.unknown()) });
const listing = z.object({ result: z.object({ tools: z.array(listedTool) }) });
const wireResult = z.object({
  result: z.object({
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
    content: z.array(z.object({ type: z.literal("text"), text: z.string() })),
  }),
});
async function result(response: Response) {
  expect(response.status).toBe(200);
  return wireResult.parse(await payload(response)).result;
}
async function success(response: Response) {
  const reply = await result(response);
  expect(reply.isError).not.toBe(true);
  const metadata = z
    .object({ authoring_schema: visualAuthoringSchema })
    .strict()
    .parse(reply.structuredContent).authoring_schema;
  expect(reply.content).toHaveLength(1);
  expect(JSON.parse(reply.content[0].text)).toEqual(metadata);
  expect(JSON.stringify(reply)).not.toContain(PRIVATE);
  return { reply, metadata };
}
async function safeFailure(response: Response, code: string) {
  const reply = await result(response);
  expect(reply.isError).toBe(true);
  const error = z
    .object({
      error: z
        .object({
          code: z.string(),
          message: z.string(),
          hint: z.string().min(1),
        })
        .strict(),
    })
    .strict()
    .parse(reply.structuredContent).error;
  expect(error.code).toBe(code);
  expect(JSON.stringify(reply)).not.toContain(PRIVATE);
  expect(reply.structuredContent).not.toHaveProperty("authoring_schema");
}
async function noAuthorizedMethod(response: Response) {
  expect(response.status).toBe(200);
  const refused = z
    .object({
      jsonrpc: z.literal("2.0"),
      id: z.literal(1),
      error: z.object({ code: z.literal(-32601), message: z.literal("Method not found") }).strict(),
    })
    .strict()
    .parse(await payload(response));
  expect(JSON.stringify(refused)).not.toContain(PRIVATE);
}

describe("real signed SDK visual authoring metadata", () => {
  it("preserves the existing admin audience and advertises a concrete bounded output", async () => {
    expect(catalog).toHaveLength(1);
    expect(catalog[0]).toMatchObject({
      name: NAME,
      audience: ["admin", "super_admin"],
      read_only: true,
      source: "registered_handler",
    });
    const access = await token(ADMIN);
    const tools = listing.parse(await payload(await rpc(access, "tools/list"))).result.tools;
    expect(tools.map((tool) => tool.name)).toEqual([NAME]);
    expect(tools[0].outputSchema).toMatchObject({
      type: "object",
      required: ["authoring_schema"],
      properties: {
        authoring_schema: {
          type: "object",
          additionalProperties: false,
          required: expect.arrayContaining([
            "sectionKinds",
            "blockKinds",
            "defaultNode",
            "documentExample",
            "limits",
            "ordering",
          ]),
          properties: {
            sectionKinds: {
              type: "array",
              minItems: sectionKinds.length,
              maxItems: sectionKinds.length,
              items: { enum: [...sectionKinds] },
            },
            blockKinds: {
              type: "array",
              minItems: blockKinds.length,
              maxItems: blockKinds.length,
              items: { enum: [...blockKinds] },
            },
            defaultNode: { type: "object", additionalProperties: false },
            documentExample: {
              type: "object",
              additionalProperties: false,
              properties: { nodes: { type: "array", maxItems: 100 } },
            },
          },
        },
      },
    });
    const response = await companion(access);
    expect(response.status).toBe(200);
    const companionTools = z
      .object({ tools: z.array(listedTool) })
      .parse(await response.json()).tools;
    expect(companionTools).toHaveLength(1);
    expect(companionTools[0].outputSchema).toEqual(tools[0].outputSchema);
    expect(clientCalls.every((entry) => entry.phase === "principal")).toBe(true);
  });

  it.each([
    [ADMIN, "admin"],
    [SUPER_ADMIN, "super_admin"],
  ] as const)(
    "runs the real admin guard for %s/%s and preserves every canonical metadata value",
    async (actor, role) => {
      const access = await token(actor);
      const tools = listing.parse(await payload(await rpc(access, "tools/list"))).result.tools;
      const { reply, metadata } = await success(await call(access));
      expect(metadata).toEqual({
        sectionKinds: [...sectionKinds],
        blockKinds: [...blockKinds],
        defaultNode: visualNodeSchema.parse({
          id: "00000000-0000-4000-8000-000000000001",
          parentId: null,
          kind: "rich_text",
          settings: {},
        }),
        documentExample: visualDocumentSchema.parse({ title: "Example" }),
        limits: { sections: 25, nodes: 100, nestedDepth: 3 },
        ordering: "Sibling order is document array order.",
      });
      expect(ajv.compile(tools[0].outputSchema)(reply.structuredContent)).toBe(true);
      expect(new TextEncoder().encode(JSON.stringify(metadata)).byteLength).toBeLessThanOrEqual(
        VISUAL_AUTHORING_OUTPUT_BYTES,
      );
      expect(roleCalls).toContainEqual({ actor, role, phase: "guard" });
      expect(roleCalls.every((entry) => entry.actor === actor)).toBe(true);
      expect(clientCalls.filter((entry) => entry.phase === "guard")).toHaveLength(1);
    },
  );

  it.each([CUSTOMER, MODERATOR, TOURNAMENT_MANAGER, MANAGER])(
    "hides the tool and refuses a known-name guess for non-admin %s",
    async (actor) => {
      const access = await token(actor);
      await noAuthorizedMethod(await rpc(access, "tools/list"));
      const response = await companion(access);
      expect(response.status).toBe(200);
      expect(z.object({ tools: z.array(listedTool) }).parse(await response.json()).tools).toEqual(
        [],
      );
      await noAuthorizedMethod(await call(access));
      expect(clientCalls.every((entry) => entry.phase === "principal")).toBe(true);
    },
  );

  it("rechecks roles after discovery instead of caching admin eligibility", async () => {
    const access = await token(ADMIN);
    expect(
      listing
        .parse(await payload(await rpc(access, "tools/list")))
        .result.tools.map((tool) => tool.name),
    ).toEqual([NAME]);
    h.roles.set(ADMIN, []);
    await noAuthorizedMethod(await call(access));
    expect(clientCalls.every((entry) => entry.phase === "principal")).toBe(true);
  });

  it("retains the actual admin guard when the role disappears after principal resolution", async () => {
    revokeBeforeGuard = true;
    await safeFailure(await call(await token(ADMIN)), "forbidden");
    expect(clientCalls.map((entry) => entry.phase)).toEqual(["principal", "guard"]);
  });

  it.each(["missing_error", "false_error", "provider_error"] as const)(
    "refuses a %s admin-role receipt without leaking backend details",
    async (mode) => {
      guardReply = mode;
      await safeFailure(await call(await token(ADMIN)), "role_check_failed");
      expect(clientCalls.map((entry) => entry.phase)).toEqual(["principal", "guard"]);
    },
  );

  it("reports a principal-backend outage before reaching the handler", async () => {
    principalFailure = true;
    const response = await call(await token(ADMIN));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await payload(response))).not.toContain(PRIVATE);
    expect(clientCalls.map((entry) => entry.phase)).toEqual(["principal"]);
  });

  it("returns a fixed error when canonical metadata construction fails", async () => {
    const parsing = vi.spyOn(visualAuthoringSchema, "parse").mockImplementationOnce(() => {
      throw new Error(PRIVATE);
    });
    try {
      await safeFailure(await call(await token(ADMIN)), "authoring_schema_unavailable");
      expect(clientCalls.map((entry) => entry.phase)).toEqual(["principal", "guard"]);
    } finally {
      parsing.mockRestore();
    }
  });

  it("verifies bearer signatures, issuer and expiry before constructing a database client", async () => {
    const access = await token(ADMIN);
    const parts = access.split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    for (const bearer of [
      undefined,
      "not-a-jwt",
      parts.join("."),
      await token(ADMIN, { exp: 1 }),
      await token(ADMIN, { iss: "https://wrong.example" }),
    ]) {
      const response = await call(bearer);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/Bearer/i);
      await response.text();
    }
    expect(h.createClient).not.toHaveBeenCalled();
  });

  it("rejects a signed token targeted at another resource before any role read", async () => {
    const response = await call(await token(ADMIN, { resource: "https://other.example/mcp" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect(await payload(response)).toMatchObject({ error: "resource_binding_required" });
    expect(h.createClient).not.toHaveBeenCalled();
  });

  it("rejects structural counterexamples through the actual serialized contract", async () => {
    const access = await token(ADMIN);
    const tools = listing.parse(await payload(await rpc(access, "tools/list"))).result.tools;
    const validate = ajv.compile(tools[0].outputSchema);
    const { metadata } = await success(await call(access));
    for (const invalid of [
      {},
      { authoring_schema: null },
      { authoring_schema: { ...metadata, private_note: PRIVATE } },
      { authoring_schema: { ...metadata, sectionKinds: [...sectionKinds, "script"] } },
      {
        authoring_schema: { ...metadata, defaultNode: { ...metadata.defaultNode, kind: "script" } },
      },
      {
        authoring_schema: {
          ...metadata,
          defaultNode: {
            ...metadata.defaultNode,
            settings: { ...metadata.defaultNode.settings, text: "x".repeat(2401) },
          },
        },
      },
      { authoring_schema: { ...metadata, limits: { ...metadata.limits, nestedDepth: 4 } } },
    ])
      expect(validate(invalid)).toBe(false);
    expect(
      visualAuthoringSchema.safeParse({ ...metadata, sectionKinds: [...sectionKinds].reverse() })
        .success,
    ).toBe(false);
    expect(
      visualAuthoringSchema.safeParse({
        ...metadata,
        documentExample: { ...metadata.documentExample, private_note: PRIVATE },
      }).success,
    ).toBe(false);
    expect(
      visualAuthoringSchema.safeParse({
        ...metadata,
        defaultNode: {
          ...metadata.defaultNode,
          settings: {
            ...metadata.defaultNode.settings,
            image: "https://example.test/private?token=secret",
          },
        },
      }).success,
    ).toBe(false);
  });

  it("enforces the UTF-8 payload budget in addition to canonical field validation", async () => {
    const { metadata } = await success(await call(await token(ADMIN)));
    // ISO datetime permits fractional seconds; the canonical node field has no
    // character cap. The whole metadata boundary still has an explicit limit.
    const largeNode = {
      ...metadata.defaultNode,
      settings: {
        ...metadata.defaultNode.settings,
        endsAt: "2026-11-25T00:00:00." + "1".repeat(VISUAL_AUTHORING_OUTPUT_BYTES) + "Z",
      },
    };
    expect(visualNodeSchema.safeParse(largeNode).success).toBe(true);
    const checked = visualAuthoringSchema.safeParse({ ...metadata, defaultNode: largeNode });
    expect(checked.success).toBe(false);
    if (!checked.success)
      expect(
        checked.error.issues.some(
          (issue) => issue.message === "Visual authoring metadata exceeds the output byte limit.",
        ),
      ).toBe(true);
  });
});
