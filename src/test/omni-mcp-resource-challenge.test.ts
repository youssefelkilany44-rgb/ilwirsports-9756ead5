// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import {
  createTanStackInvokeToolHandler,
  createTanStackMcpHandler,
} from "@lovable.dev/mcp-js/stacks/tanstack";
import { z } from "zod";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { resolveVerifiedPrincipal } from "@/lib/mcp/domains/principal.server";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";

const boundary = vi.hoisted(() => ({
  roles: new Map<string, readonly string[]>(),
  client: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  entered: vi.fn(),
}));
// Replace only the user-scoped database boundary. The real SDK authorizer,
// binding predicate, principal resolver, registry and transport all execute.
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseForUser: (ctx: ToolContext) => boundary.client(ctx),
}));

const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://resource-challenge-test.supabase.co/auth/v1";
const JWKS = ISSUER + "/.well-known/jwks.json";
const CLIENT = "exclusive-resource-challenge-test";
const ADMIN = "44444444-4444-4444-8444-444444444444";
const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const ID_HEADER = "x-ilwir-mcp-request-id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METADATA = "https://ilwirsports.app/.well-known/oauth-protected-resource";
const CHALLENGE = `Bearer realm="mcp", resource_metadata="${METADATA}", error="invalid_token"`;
const PRIVATE = "PRIVATE_RECIPIENT_REQUEST_SENTINEL";
const resolve = vi.fn(resolveVerifiedPrincipal);
let key: webcrypto.CryptoKeyPair;
let jwk: Record<string, unknown>;
const fetchJwks = vi.fn(async (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url !== JWKS) throw new Error("Unexpected network request in resource challenge test");
  return Response.json({ keys: [jwk] });
});

const tools = (["echo", "admin_select"] as const).map((name) =>
  defineTool({
    name,
    title: name,
    description: "Read-only transport fixture for " + name,
    inputSchema: {},
    outputSchema: { name: z.enum(["echo", "admin_select"]), actor_id: z.string().uuid() },
    annotations: { readOnlyHint: true },
    handler: (_input, ctx) => {
      const actor = ctx.getUserId();
      if (!actor) throw new Error("Verified actor required");
      boundary.entered(name, actor);
      return {
        content: [{ type: "text" as const, text: name }],
        structuredContent: { name, actor_id: actor },
      };
    },
  }),
);
type TransportOptions = Omit<
  NonNullable<Parameters<typeof createTanStackMcpHandler>[1]>,
  "configureServer"
>;
type Configuration = {
  options?: TransportOptions;
  protectedResourceMetadataUrl?: string;
  requiredScopes?: readonly string[];
};
function fixture(config: Configuration = {}) {
  const definition = defineMcp({
    name: "resource-challenge-test",
    title: "Resource challenge test",
    version: "1.0.0",
    instructions: "Read-only transport test tools",
    metrics: false,
    auth: auth.oauth.issuer({
      issuer: ISSUER,
      resource: RESOURCE,
      acceptedAudiences: ["authenticated", RESOURCE],
      requireOAuthClientClaim: true,
      jwksUri: JWKS,
      protectedResourceMetadataUrl: config.protectedResourceMetadataUrl,
      requiredScopes: config.requiredScopes,
    }),
    tools,
  });
  const options = config.options ?? {
    resourcePath: "/mcp",
    metadataPath: "/.well-known/oauth-protected-resource",
    trustForwardedHost: true,
  };
  const scoped = createOmniScopedTransport(definition, buildOmniRegistry(tools), {
    binding: { resource: RESOURCE, exclusiveClients: [CLIENT] },
    options,
    resolve,
  });
  const empty = defineMcp({ ...definition, tools: [], instructions: "", metrics: false });
  return {
    scoped,
    definition,
    options,
    sdkInvoke: createTanStackInvokeToolHandler(empty, options),
  };
}
const standard = fixture();
function request(method: string, url: string, access?: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(access ? { authorization: "Bearer " + access } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function rpc(method: string, params: unknown = {}) {
  return { jsonrpc: "2.0", id: 1, method, params };
}
async function token(sub: string, extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input =
    encode({ alg: "ES256", typ: "JWT", kid: "resource-challenge-key" }) +
    "." +
    encode({
      sub,
      iss: ISSUER,
      aud: "authenticated",
      client_id: CLIENT,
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
async function rpcJson(response: Response): Promise<unknown> {
  const raw = await response.text();
  const event = raw.split(/\r?\n/).find((line) => line.startsWith("data:"));
  return JSON.parse(event ? event.slice(5).trim() : raw);
}
function expectNoPrincipalWork() {
  expect(resolve).not.toHaveBeenCalled();
  expect(boundary.client).not.toHaveBeenCalled();
  expect(boundary.rpc).not.toHaveBeenCalled();
  expect(boundary.from).not.toHaveBeenCalled();
  expect(boundary.entered).not.toHaveBeenCalled();
}
async function expectBindingChallenge(response: Response, challenge = CHALLENGE) {
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toBe(challenge);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("vary")).toMatch(/Authorization/i);
  expect(response.headers.get("access-control-expose-headers")).toMatch(/WWW-Authenticate/i);
  expect(response.headers.get("access-control-expose-headers")).toContain(ID_HEADER);
  expect(response.headers.get("x-ilwir-mcp-recovery")).toBe("refresh_or_authorize");
  expect(response.headers.get(ID_HEADER)).toMatch(UUID);
  const body = z
    .object({ error: z.string(), request_id: z.string().uuid(), hint: z.string() })
    .strict()
    .parse(await response.json());
  expect(body.error).toBe("resource_binding_required");
  expect(body.request_id).toBe(response.headers.get(ID_HEADER));
  expect(body.hint).toBe(
    "Use an OAuth grant for the canonical ILWIR merchant resource. Ask the administrator to verify this client's registration; refreshing alone may not fix a mismatched resource. Never use a token for another resource.",
  );
  return body;
}

beforeAll(async () => {
  const generated = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  if (!("privateKey" in generated)) throw new Error("Expected signing key pair");
  key = generated;
  jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", key.publicKey)),
    alg: "ES256",
    use: "sig",
    kid: "resource-challenge-key",
  };
  vi.stubGlobal("fetch", fetchJwks);
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  boundary.roles.clear();
  boundary.roles.set(ADMIN, ["admin"]);
  boundary.roles.set(CUSTOMER, []);
  boundary.client.mockImplementation((ctx: ToolContext) => {
    const actor = ctx.getUserId();
    if (ctx.isAuthenticated() !== true || !actor || !ctx.getToken())
      throw new Error("Database boundary requires the verified SDK context");
    return {
      rpc(name: string, args: { _user_id: string; _role: string }) {
        boundary.rpc(name, args);
        if (name !== "has_role" || args._user_id !== actor)
          throw new Error("Unexpected principal RPC or actor");
        return {
          abortSignal: async (_signal: AbortSignal) => ({
            data: boundary.roles.get(actor)?.includes(args._role) === true,
            error: null,
          }),
        };
      },
      from(table: string) {
        boundary.from(table);
        if (table !== "sessions") throw new Error("Unexpected principal table");
        const query = {
          select(projection: string) {
            if (projection !== "id, host_id") throw new Error("Unexpected host projection");
            return query;
          },
          eq(column: string, value: string) {
            if (column !== "host_id" || value !== actor)
              throw new Error("Unexpected host predicate");
            return query;
          },
          limit(count: number) {
            if (count !== 1) throw new Error("Unexpected host bound");
            return query;
          },
          abortSignal: async (_signal: AbortSignal) => ({ data: [], error: null }),
        };
        return query;
      },
    };
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => vi.unstubAllGlobals());

type Surface = {
  name: string;
  method: string;
  path: string;
  kind: "mcp" | "list" | "invoke" | "guidance";
  body?: unknown;
};
const surfaces: readonly Surface[] = [
  { name: "MCP list", kind: "mcp", method: "POST", path: "/mcp", body: rpc("tools/list") },
  {
    name: "MCP call",
    kind: "mcp",
    method: "POST",
    path: "/mcp",
    body: rpc("tools/call", { name: "admin_select", arguments: { private: PRIVATE } }),
  },
  { name: "MCP HEAD", kind: "mcp", method: "HEAD", path: "/mcp" },
  { name: "REST list", kind: "list", method: "GET", path: "/.mcp/list-tools" },
  { name: "REST list HEAD", kind: "list", method: "HEAD", path: "/.mcp/list-tools" },
  {
    name: "REST invoke",
    kind: "invoke",
    method: "POST",
    path: "/.mcp/invoke-tool/admin_select",
    body: { private: PRIVATE },
  },
  {
    name: "REST invoke HEAD",
    kind: "invoke",
    method: "HEAD",
    path: "/.mcp/invoke-tool/admin_select",
  },
  { name: "guidance", kind: "guidance", method: "GET", path: "/.mcp/merchant-guidance.md" },
  { name: "guidance HEAD", kind: "guidance", method: "HEAD", path: "/.mcp/merchant-guidance.md" },
];
async function dispatch(surface: Surface, req: Request) {
  return surface.kind === "invoke"
    ? standard.scoped.invoke({ request: req, params: { tool: "admin_select" } })
    : standard.scoped[surface.kind]({ request: req });
}

describe("verified recipient failures use the canonical OAuth challenge", () => {
  it.each(surfaces)(
    "returns a private correlated 401 on $name before any principal or body hint",
    async (surface) => {
      const access = await token(ADMIN, { resource: "https://other.example/mcp" });
      const req = request(
        surface.method,
        "https://untrusted-request.example" + surface.path + "?private=" + PRIVATE,
        access,
        surface.body,
      );
      req.headers.set("host", "untrusted-host.example");
      req.headers.set("forwarded", "host=untrusted-forwarded.example;proto=http");
      req.headers.set("x-forwarded-host", "untrusted-x-forwarded.example");
      req.headers.set("x-forwarded-proto", "http");
      req.headers.set(ID_HEADER, PRIVATE);
      const clone = vi.spyOn(req, "clone");
      const readText = vi.spyOn(req, "text");
      const readJson = vi.spyOn(req, "json");
      const response = await dispatch(surface, req);
      const body = await expectBindingChallenge(response);
      expectNoPrincipalWork();
      expect(clone).not.toHaveBeenCalled();
      expect(readText).not.toHaveBeenCalled();
      expect(readJson).not.toHaveBeenCalled();
      expect(req.bodyUsed).toBe(false);
      // The installed SDK fetches JWKS once per verification. Header generation
      // adds no second authentication request or network operation.
      expect(fetchJwks).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith("[ilwir-mcp] request_failed", {
        request_id: body.request_id,
        status: 401,
        recovery: "refresh_or_authorize",
      });
      const visible = JSON.stringify([
        body,
        [...response.headers],
        vi.mocked(console.warn).mock.calls,
      ]);
      for (const secret of [
        PRIVATE,
        access,
        ADMIN,
        CLIENT,
        "untrusted-host.example",
        "untrusted-forwarded.example",
        "untrusted-x-forwarded.example",
        "other.example",
      ])
        expect(visible).not.toContain(secret);
    },
  );

  it.each([
    { name: "an explicit other resource", claims: { resource: "https://other.example/mcp" } },
    { name: "an unbound client with a broad audience", claims: { client_id: "unrelated-client" } },
    {
      name: "a conflicting audience",
      claims: { aud: ["authenticated", "https://other.example/mcp"] },
    },
    {
      name: "a mixed canonical and other audience",
      claims: { aud: ["authenticated", RESOURCE, "https://other.example/mcp"] },
    },
    {
      name: "multiple resource recipients",
      claims: { resource: [RESOURCE, "https://other.example/mcp"] },
    },
  ])("keeps rejecting $name after signature verification", async ({ claims }) => {
    const response = await standard.scoped.mcp({
      request: request("POST", RESOURCE, await token(CUSTOMER, claims), rpc("tools/list")),
    });
    await expectBindingChallenge(response);
    expectNoPrincipalWork();
    expect(fetchJwks).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: "default metadata", config: {}, metadata: METADATA, scope: undefined },
    {
      name: "SDK default metadata when metadataPath is omitted",
      config: { options: { resourcePath: "/mcp" } },
      metadata: METADATA,
      scope: undefined,
    },
    {
      name: "a custom metadata path",
      config: { options: { resourcePath: "/mcp", metadataPath: "/.well-known/merchant-resource" } },
      metadata: "https://ilwirsports.app/.well-known/merchant-resource",
      scope: undefined,
    },
    {
      name: "external protected-resource metadata",
      config: {
        options: { resourcePath: "/mcp" },
        protectedResourceMetadataUrl: "https://metadata.example/merchant.json",
      },
      metadata: "https://metadata.example/merchant.json",
      scope: undefined,
    },
    {
      name: "configured required scopes",
      config: { requiredScopes: ["merchant:read", "profile:read"] },
      metadata: METADATA,
      scope: "merchant:read profile:read",
    },
  ])("matches the actual SDK challenge for $name", async ({ config, metadata, scope }) => {
    const custom = fixture(config);
    expect(fetchJwks).not.toHaveBeenCalled();
    const unauthenticated = await custom.sdkInvoke({
      request: request("POST", "https://hostile.example/.mcp/invoke-tool/echo", undefined, {}),
      params: { tool: "echo" },
    });
    expect(unauthenticated.status).toBe(401);
    const sdkChallenge = unauthenticated.headers.get("www-authenticate");
    expect(sdkChallenge).toBe(
      `Bearer realm="mcp", resource_metadata="${metadata}"${scope ? `, scope="${scope}"` : ""}`,
    );
    expect(fetchJwks).not.toHaveBeenCalled();
    const response = await custom.scoped.mcp({
      request: request(
        "POST",
        "https://hostile.example/mcp",
        await token(ADMIN, {
          resource: "https://other.example/mcp",
          ...(scope ? { scope } : {}),
        }),
        rpc("tools/list"),
      ),
    });
    await expectBindingChallenge(response, sdkChallenge + ', error="invalid_token"');
    expectNoPrincipalWork();
    expect(fetchJwks).toHaveBeenCalledTimes(1);
  });

  it.each([
    "https://metadata.example/merchant.json?version=1",
    "https://metadata.example/merchant.json#fragment",
  ])("preserves SDK rejection of a query or fragment in external metadata %s", (url) => {
    expect(() =>
      fixture({
        options: { resourcePath: "/mcp" },
        protectedResourceMetadataUrl: url,
      }),
    ).toThrow(/must not include query or fragment/);
    expect(fetchJwks).not.toHaveBeenCalled();
    expectNoPrincipalWork();
  });

  it("preserves SDK rejection of conflicting metadata configuration before any request", () => {
    expect(() =>
      fixture({ protectedResourceMetadataUrl: "https://metadata.example/merchant.json" }),
    ).toThrow(/metadataPath.*protectedResourceMetadataUrl/);
    expect(fetchJwks).not.toHaveBeenCalled();
    expectNoPrincipalWork();
  });

  it.each([
    { name: "missing bearer", claims: undefined },
    { name: "expired token", claims: { exp: 1 } },
    { name: "wrong issuer", claims: { iss: "https://other-issuer.example" } },
    { name: "wrong audience", claims: { aud: "https://other.example/mcp" } },
  ])("preserves the actual SDK body and challenge for $name", async ({ claims }) => {
    const access = claims === undefined ? undefined : await token(ADMIN, claims);
    const original = await standard.sdkInvoke({
      request: request("POST", RESOURCE, access, {}),
      params: { tool: "echo" },
    });
    const wrapped = await standard.scoped.mcp({
      request: request("POST", RESOURCE, access, rpc("tools/list")),
    });
    expect(original.status).toBe(401);
    expect(wrapped.status).toBe(original.status);
    expect(wrapped.headers.get("www-authenticate")).toBe(original.headers.get("www-authenticate"));
    expect(await wrapped.text()).toBe(await original.text());
    expectNoPrincipalWork();
  });

  it("preserves the SDK insufficient-scope 403 before the recipient predicate", async () => {
    const custom = fixture({ requiredScopes: ["merchant:read"] });
    const access = await token(ADMIN, {
      resource: "https://other.example/mcp",
      scope: "profile:read",
    });
    const original = await custom.sdkInvoke({
      request: request("POST", RESOURCE, access, {}),
      params: { tool: "echo" },
    });
    const wrapped = await custom.scoped.mcp({
      request: request("POST", RESOURCE, access, rpc("tools/list")),
    });
    expect(original.status).toBe(403);
    expect(wrapped.status).toBe(403);
    expect(wrapped.headers.get("www-authenticate")).toBe(original.headers.get("www-authenticate"));
    expect(wrapped.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    expect(await wrapped.text()).toBe(await original.text());
    expectNoPrincipalWork();
  });

  it.each([
    { name: "the configured exclusive client", claims: {} },
    {
      name: "an exact explicit resource",
      claims: { client_id: "other-client", resource: RESOURCE },
    },
    { name: "an exact resource audience", claims: { client_id: "other-client", aud: RESOURCE } },
  ])("keeps accepting $name and runs the real principal resolver", async ({ claims }) => {
    const response = await standard.scoped.mcp({
      request: request("POST", RESOURCE, await token(ADMIN, claims), rpc("tools/list")),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    const output = z
      .object({ result: z.object({ tools: z.array(z.object({ name: z.string() })) }) })
      .parse(await rpcJson(response));
    expect(output.result.tools.map((tool) => tool.name).sort()).toEqual(["admin_select", "echo"]);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(boundary.client).toHaveBeenCalledTimes(1);
    expect(boundary.rpc).toHaveBeenCalledWith("has_role", { _user_id: ADMIN, _role: "admin" });
    expect(boundary.from).toHaveBeenCalledWith("sessions");
    expect(boundary.entered).not.toHaveBeenCalled();
  });

  it("keeps genuine guidance permission denial at 403 and hidden direct tools at 404", async () => {
    const access = await token(CUSTOMER);
    const guidance = await standard.scoped.guidance({
      request: request("GET", "https://ilwirsports.app/.mcp/merchant-guidance.md", access),
    });
    expect(guidance.status).toBe(403);
    expect(guidance.headers.get("www-authenticate")).toBeNull();
    expect(await guidance.json()).toMatchObject({ error: "forbidden" });
    const hidden = await standard.scoped.invoke({
      request: request("POST", "https://ilwirsports.app/.mcp/invoke-tool/admin_select", access, {}),
      params: { tool: "admin_select" },
    });
    expect(hidden.status).toBe(404);
    expect(hidden.headers.get("www-authenticate")).toBeNull();
    expect(boundary.entered).not.toHaveBeenCalled();
    expect(boundary.client).toHaveBeenCalledTimes(2);
  });

  it("retains the actual SDK raw hidden-tool error and permits a visible read", async () => {
    const access = await token(CUSTOMER);
    const hiddenCall = rpc("tools/call", { name: "admin_select", arguments: {} });
    const filtered = defineMcp({ ...standard.definition, tools: [tools[0]] });
    const original = await createTanStackMcpHandler(
      filtered,
      standard.options,
    )({
      request: request("POST", RESOURCE, access, hiddenCall),
    });
    const wrapped = await standard.scoped.mcp({
      request: request("POST", RESOURCE, access, hiddenCall),
    });
    expect(wrapped.status).toBe(original.status);
    expect(await rpcJson(wrapped)).toEqual(await rpcJson(original));
    expect(boundary.entered).not.toHaveBeenCalled();
    const read = await standard.scoped.mcp({
      request: request(
        "POST",
        RESOURCE,
        access,
        rpc("tools/call", { name: "echo", arguments: {} }),
      ),
    });
    expect(read.status).toBe(200);
    expect(await rpcJson(read)).toMatchObject({
      result: { structuredContent: { name: "echo", actor_id: CUSTOMER } },
    });
    expect(boundary.entered).toHaveBeenCalledTimes(1);
    expect(boundary.entered).toHaveBeenCalledWith("echo", CUSTOMER);
  });

  it("keeps OPTIONS preflight unauthenticated across all four handlers", async () => {
    for (const surface of surfaces.filter((value) =>
      ["MCP list", "REST list", "REST invoke", "guidance"].includes(value.name),
    )) {
      const response = await dispatch(
        surface,
        request("OPTIONS", "https://ilwirsports.app" + surface.path),
      );
      expect(response.ok).toBe(true);
      expect(response.headers.get("www-authenticate")).toBeNull();
      expect(await response.text()).not.toContain("admin_select");
    }
    expectNoPrincipalWork();
    expect(fetchJwks).not.toHaveBeenCalled();
  });
});
