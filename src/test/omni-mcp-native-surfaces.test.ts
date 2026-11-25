// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { z } from "zod";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import type { OmniVerifiedPrincipal } from "@/lib/mcp/domains/principal.server";
import * as guidance from "@/lib/mcp/domains/merchant-guidance";
import {
  createMerchantNativeConfigurator,
  nativeRequestIdentity,
  MERCHANT_NATIVE_GUIDANCE_PROMPT,
  MERCHANT_NATIVE_GUIDANCE_URI,
  type NativeServerConfigurator,
} from "@/lib/mcp/domains/native-surfaces.server";

/** Real installed SDK/JWT verification with local signed JWKS and role fixtures.
 * This is not a hosted OAuth/provider acceptance test or a business-service test.
 */
const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://native-test.supabase.co/auth/v1";
const CLIENT = "exclusive-ilwir-native-test";
const ADMIN = "11111111-1111-4111-8111-111111111111";
const CUSTOMER = "22222222-2222-4222-8222-222222222222";
const MANAGER = "33333333-3333-4333-8333-333333333333";
const OUTAGE = "44444444-4444-4444-8444-444444444444";
const SUPER_ADMIN = "55555555-5555-4555-8555-555555555555";
const SECRET = "PRIVATE_NATIVE_TEST_BACKEND_SECRET";
const PROBE = "omni_internal_verified_principal";
const binding = { resource: RESOURCE, exclusiveClients: [CLIENT] };
const options = {
  resourcePath: "/mcp",
  metadataPath: "/.well-known/oauth-protected-resource",
};
const initialize = {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "native-contract-test", version: "1.0.0" },
};
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];
let jwk: Record<string, unknown>;

beforeAll(async () => {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in pair) || !("publicKey" in pair)) {
    throw new Error("Expected an asymmetric test key pair");
  }
  signingKey = pair.privateKey;
  jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", pair.publicKey)),
    alg: "ES256",
    use: "sig",
    kid: "omni-native-key",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === ISSUER + "/.well-known/jwks.json") {
        return Response.json({ keys: [jwk] });
      }
      throw new Error("External network is disabled in the native protocol test");
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => vi.restoreAllMocks());

async function token(sub: string, extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  const input =
    encode({ alg: "ES256", typ: "JWT", kid: "omni-native-key" }) +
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
    signingKey,
    Buffer.from(input),
  );
  return input + "." + Buffer.from(signature).toString("base64url");
}

const ran = vi.fn();
const tools = ["echo", "get_my_profile", "admin_select"].map((name) =>
  defineTool({
    name,
    title: name,
    description: "Isolated existing-policy transport fixture: " + name,
    inputSchema: { text: z.string().optional() },
    annotations: { readOnlyHint: true },
    handler: (args, ctx) => {
      ran(name, ctx.getUserId());
      return {
        content: [{ type: "text" as const, text: args.text ?? name }],
      };
    },
  }),
);
const definition = defineMcp({
  name: "ilwir-native-contract",
  title: "Native contract test",
  version: "1.0.0",
  instructions: "Existing protected merchant instructions",
  metrics: false,
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: ISSUER + "/.well-known/jwks.json",
  }),
  tools,
});
const roles = new Map<string, readonly string[]>();
const resolver = vi.fn(async (ctx: ToolContext, full: boolean): Promise<OmniVerifiedPrincipal> => {
  expect(ctx.isAuthenticated()).toBe(true);
  const userId = ctx.getUserId();
  if (userId === OUTAGE && full) throw new Error(SECRET);
  const staffRoles = full ? [...(roles.get(userId ?? "") ?? [])] : [];
  return {
    authenticated: true,
    staffRole: staffRoles[0] ?? null,
    staffRoles,
    isHost: false,
  };
});
const route = createOmniScopedTransport(definition, buildOmniRegistry(tools), {
  resolve: resolver,
  binding,
  options,
});

beforeEach(() => {
  roles.clear();
  roles.set(ADMIN, ["admin"]);
  roles.set(SUPER_ADMIN, ["super_admin"]);
  roles.set(MANAGER, ["store_manager"]);
  resolver.mockClear();
  ran.mockClear();
});

function request(method: string, url: string, access?: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(access ? { authorization: "Bearer " + access } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const rpc = (method: string, params: unknown = {}, id = 1) => ({
  jsonrpc: "2.0",
  id,
  method,
  params,
});
const call = (access: string | undefined, method: string, params: unknown = {}) =>
  route.mcp({ request: request("POST", RESOURCE, access, rpc(method, params)) });

interface RpcEnvelope {
  id?: number | string | null;
  result?: {
    capabilities?: {
      resources?: { subscribe?: boolean; listChanged?: boolean };
      prompts?: { listChanged?: boolean };
    };
    resources?: Array<{ name: string; uri: string; mimeType?: string }>;
    resourceTemplates?: unknown[];
    contents?: Array<{ uri: string; mimeType?: string; text?: string }>;
    prompts?: Array<{ name: string; arguments?: unknown[] }>;
    messages?: Array<{ role: string; content: { type: string; text?: string } }>;
    tools?: Array<{ name: string }>;
    content?: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  error?: { code?: number; message?: string } | string;
}
async function readMessages(response: Response) {
  const raw = await response.text();
  const payloads = raw
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  const parsed: RpcEnvelope[] = payloads.length
    ? payloads.map((data) => JSON.parse(data) as RpcEnvelope)
    : [JSON.parse(raw) as RpcEnvelope];
  return { raw, messages: parsed };
}
async function readRpc(response: Response) {
  const { raw, messages } = await readMessages(response);
  expect(messages).toHaveLength(1);
  return { raw, body: messages[0] };
}
function quietLogs() {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => JSON.stringify([log.mock.calls, info.mock.calls, warn.mock.calls, error.mock.calls]);
}

describe("native guidance on the signed scoped SDK transport", () => {
  it.each([ADMIN, SUPER_ADMIN])(
    "initializes the full principal and advertises only implemented native capabilities for %s",
    async (userId) => {
      const response = await call(await token(userId), "initialize", initialize);
      expect(response.status).toBe(200);
      const { body } = await readRpc(response);
      expect(body.error).toBeUndefined();
      expect(body.result?.capabilities?.resources).toEqual({
        subscribe: false,
        listChanged: false,
      });
      expect(body.result?.capabilities?.prompts).toEqual({ listChanged: false });
      expect(resolver).toHaveBeenCalledTimes(1);
      expect(resolver.mock.calls[0][1]).toBe(true);
      expect(resolver.mock.calls[0][0].getUserId()).toBe(userId);
      expect(ran).not.toHaveBeenCalled();
    },
  );

  it("serves actual native resource/prompt results and preserves the HTTP guidance body", async () => {
    const access = await token(ADMIN);
    const list = await readRpc(await call(access, "resources/list"));
    expect(list.body.error).toBeUndefined();
    expect(list.body.result?.resources).toEqual([
      expect.objectContaining({
        name: "ilwir_merchant_guidance",
        uri: MERCHANT_NATIVE_GUIDANCE_URI,
        mimeType: "text/markdown",
      }),
    ]);
    const templates = await readRpc(await call(access, "resources/templates/list"));
    expect(templates.body.result?.resourceTemplates).toEqual([]);
    const read = await readRpc(
      await call(access, "resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }),
    );
    expect(read.body.error).toBeUndefined();
    expect(read.body.result?.contents).toEqual([
      {
        uri: MERCHANT_NATIVE_GUIDANCE_URI,
        mimeType: "text/markdown",
        text: guidance.MERCHANT_GUIDANCE_BODY,
      },
    ]);
    expect(read.raw).not.toContain("not an MCP resources/list");
    const prompts = await readRpc(await call(access, "prompts/list"));
    expect(prompts.body.result?.prompts).toEqual([
      expect.objectContaining({ name: MERCHANT_NATIVE_GUIDANCE_PROMPT }),
    ]);
    const prompt = await readRpc(
      await call(access, "prompts/get", {
        name: MERCHANT_NATIVE_GUIDANCE_PROMPT,
        arguments: {},
      }),
    );
    expect(prompt.body.error).toBeUndefined();
    expect(prompt.body.result?.messages).toEqual([
      { role: "user", content: { type: "text", text: guidance.MERCHANT_GUIDANCE_BODY } },
    ]);
    const http = await route.guidance({
      request: request("GET", guidance.MERCHANT_GUIDANCE_URL, access),
    });
    expect(await http.text()).toBe(guidance.MERCHANT_GUIDANCE);
    expect(http.headers.get("cache-control")).toBe("no-store");
    expect(ran).not.toHaveBeenCalled();
  });

  it.each([CUSTOMER, MANAGER])(
    "hides native surfaces and rejects guessed reads/gets for %s",
    async (userId) => {
      const access = await token(userId);
      const init = await readRpc(await call(access, "initialize", initialize));
      expect(init.body.result?.capabilities?.resources).toBeUndefined();
      expect(init.body.result?.capabilities?.prompts).toBeUndefined();
      for (const [method, params] of [
        ["resources/list", {}],
        ["prompts/list", {}],
        ["resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }],
        ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT }],
      ] as const) {
        const { raw, body } = await readRpc(await call(access, method, params));
        expect(body.error).toBeDefined();
        expect(body.result).toBeUndefined();
        expect(raw).not.toContain("Authorized merchant agent guidance");
      }
      expect(ran).not.toHaveBeenCalled();
    },
  );

  it("refreshes role access after initialize and isolates concurrent actors", async () => {
    const access = await token(ADMIN);
    const before = await readRpc(await call(access, "initialize", initialize));
    expect(before.body.result?.capabilities?.resources).toBeDefined();
    roles.set(ADMIN, []);
    for (const [method, params] of [
      ["resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }],
      ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT }],
    ] as const) {
      expect((await readRpc(await call(access, method, params))).body.error).toBeDefined();
    }
    roles.set(ADMIN, ["admin"]);
    const [admin, customer] = await Promise.all([
      call(access, "resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }),
      call(await token(CUSTOMER), "resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }),
    ]);
    expect((await readRpc(admin)).body.result?.contents?.[0].text).toBe(
      guidance.MERCHANT_GUIDANCE_BODY,
    );
    expect((await readRpc(customer)).body.error).toBeDefined();
    expect(new Set(resolver.mock.calls.map(([ctx]) => ctx)).size).toBe(resolver.mock.calls.length);
    expect(ran).not.toHaveBeenCalled();
  });

  it("fails before native registration on invalid signatures, missing/expired tokens and wrong binding", async () => {
    const allowed = await token(ADMIN);
    const parts = allowed.split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    for (const access of [
      undefined,
      "not-a-jwt",
      parts.join("."),
      await token(ADMIN, { exp: 1 }),
      await token(ADMIN, { iss: "https://wrong.example" }),
    ]) {
      const response = await call(access, "resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/Bearer/i);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    for (const access of [
      await token(ADMIN, { resource: "https://other.example/mcp" }),
      await token(ADMIN, { client_id: "unrelated-client" }),
      await token(ADMIN, { aud: ["authenticated", RESOURCE, "https://other.example/mcp"] }),
    ]) {
      const response = await call(access, "prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe(
        'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
      );
    }
    expect(resolver).not.toHaveBeenCalled();
    expect(ran).not.toHaveBeenCalled();
  });

  it("fails initialize safely when the full role backend is unavailable while public tool calls stay lightweight", async () => {
    const logs = quietLogs();
    const access = await token(OUTAGE);
    const response = await call(access, "initialize", initialize);
    expect(response.status).toBe(503);
    const raw = await response.text();
    expect(raw).toContain("principal_unavailable");
    expect(raw + logs()).not.toContain(SECRET);
    const echo = await readRpc(
      await call(access, "tools/call", { name: "echo", arguments: { text: "still permitted" } }),
    );
    expect(echo.body.result?.content?.[0].text).toBe("still permitted");
    expect(resolver.mock.calls.map(([, full]) => full)).toEqual([true, false]);
  });

  it("uses actual SDK validation for malformed native params and rejects unknown URI/prompt names", async () => {
    const access = await token(ADMIN);
    for (const [method, params] of [
      ["resources/read", {}],
      ["resources/read", { uri: 42 }],
      ["resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI + "/unknown" }],
      ["resources/read", { uri: "https://untrusted.example/private" }],
      ["prompts/get", { name: 42 }],
      ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT + "_unknown" }],
      ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT, arguments: { unsupported: 42 } }],
    ] as const) {
      const { raw, body } = await readRpc(await call(access, method, params));
      expect(body.error).toBeDefined();
      expect(body.result).toBeUndefined();
      expect(raw).not.toContain("Authorized merchant agent guidance");
    }
    expect(ran).not.toHaveBeenCalled();
  });

  it("preserves scoped tools/REST and applies the native hook only to the final POST", async () => {
    const injected = vi.fn();
    const extraOptions = { ...options, configureServer: injected };
    const scoped = createOmniScopedTransport(definition, buildOmniRegistry(tools), {
      resolve: resolver,
      binding,
      options: extraOptions,
    });
    const access = await token(ADMIN);
    const preflight = await scoped.mcp({ request: request("OPTIONS", RESOURCE) });
    expect(preflight.ok).toBe(true);
    expect(await preflight.text()).not.toContain("merchant guidance");
    const unsupported = await scoped.mcp({ request: request("PUT", RESOURCE, access, {}) });
    expect(unsupported.status).toBe(405);
    const rest = await scoped.list({
      request: request("GET", "https://ilwirsports.app/.mcp/list-tools", await token(CUSTOMER)),
    });
    const restRaw = await rest.text();
    expect(rest.status).toBe(200);
    expect(restRaw).toContain("get_my_profile");
    expect(restRaw).not.toContain("admin_select");
    expect(restRaw).not.toContain(PROBE);
    const invoked = await scoped.invoke({
      request: request("POST", "https://ilwirsports.app/.mcp/invoke-tool/echo", access, {
        text: "REST preserved",
      }),
      params: { tool: "echo" },
    });
    expect(invoked.status).toBe(200);
    expect(await invoked.text()).toContain("REST preserved");
    const native = await readRpc(
      await scoped.mcp({ request: request("POST", RESOURCE, access, rpc("resources/list")) }),
    );
    expect(native.body.result?.resources?.[0].uri).toBe(MERCHANT_NATIVE_GUIDANCE_URI);
    expect(injected).not.toHaveBeenCalled();
  });

  it("preserves a mixed native/tool batch through the actual SDK", async () => {
    const response = await route.mcp({
      request: request("POST", RESOURCE, await token(ADMIN), [
        rpc("tools/call", { name: "echo", arguments: { text: "batch echo" } }, 1),
        rpc("prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT }, 2),
      ]),
    });
    expect(response.status).toBe(200);
    const { messages } = await readMessages(response);
    expect(messages).toHaveLength(2);
    expect(messages.find((message) => message.id === 1)?.result?.content?.[0].text).toBe(
      "batch echo",
    );
    expect(messages.find((message) => message.id === 2)?.result?.messages?.[0].content.text).toBe(
      guidance.MERCHANT_GUIDANCE_BODY,
    );
    expect(ran).toHaveBeenCalledTimes(1);
    expect(resolver.mock.calls[0][1]).toBe(true);
  });

  it("sanitizes registration exceptions in both the HTTP response and SDK logger", async () => {
    const logs = quietLogs();
    vi.spyOn(guidance, "hasMerchantGuidanceAccess").mockImplementationOnce(() => {
      throw new Error(SECRET);
    });
    const response = await call(await token(ADMIN), "initialize", initialize);
    expect(response.status).toBe(500);
    const { raw, body } = await readRpc(response);
    expect(body.error).toBeDefined();
    expect(body.result).toBeUndefined();
    expect(raw + logs()).not.toContain(SECRET);
  });

  it.each([
    ["resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }],
    ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT }],
  ] as const)(
    "sanitizes %s callback failures before the native SDK error boundary",
    async (method, params) => {
      const logs = quietLogs();
      const actualAccess = guidance.hasMerchantGuidanceAccess;
      let checks = 0;
      vi.spyOn(guidance, "hasMerchantGuidanceAccess").mockImplementation((principal) => {
        if (++checks === 2) throw new Error(SECRET);
        return actualAccess(principal);
      });
      const { raw, body } = await readRpc(await call(await token(ADMIN), method, params));
      expect(checks).toBe(2);
      expect(body.error).toBeDefined();
      expect(raw).toContain("native_operation_unavailable");
      expect(raw + logs()).not.toContain(SECRET);
    },
  );
});

describe("native registration and callback guards with real SDK contexts", () => {
  const principal = (): OmniVerifiedPrincipal => ({
    authenticated: true,
    staffRole: "admin",
    staffRoles: ["admin"],
    isHost: false,
  });
  const configured = (configureServer: NativeServerConfigurator) =>
    createTanStackMcpHandler(definition, { ...options, configureServer });
  const invoke = async (
    configureServer: NativeServerConfigurator,
    method: string,
    params: unknown = {},
  ) =>
    configured(configureServer)({
      request: request("POST", RESOURCE, await token(ADMIN), rpc(method, params)),
    });

  it("never invokes the public SDK hook when bearer verification fails", async () => {
    const hook = vi.fn<NativeServerConfigurator>();
    const handler = configured(hook);
    for (const access of [undefined, "not-a-jwt", await token(ADMIN, { aud: "wrong-audience" })]) {
      const response = await handler({
        request: request("POST", RESOURCE, access, rpc("resources/list")),
      });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/Bearer/i);
    }
    expect(hook).not.toHaveBeenCalled();
  });

  it("awaits async registration and uses distinct server/context instances for concurrent requests", async () => {
    const instances: Array<Parameters<NativeServerConfigurator>> = [];
    const hook: NativeServerConfigurator = async (server, ctx) => {
      instances.push([server, ctx]);
      await Promise.resolve();
      createMerchantNativeConfigurator({
        principal: principal(),
        identity: nativeRequestIdentity(ctx),
        binding,
        guidanceBody: guidance.MERCHANT_GUIDANCE_BODY,
      })(server, ctx);
    };
    const handler = configured(hook);
    const [first, second] = await Promise.all([
      handler({
        request: request("POST", RESOURCE, await token(ADMIN), rpc("initialize", initialize)),
      }),
      handler({ request: request("POST", RESOURCE, await token(ADMIN), rpc("resources/list")) }),
    ]);
    expect((await readRpc(first)).body.result?.capabilities?.resources?.listChanged).toBe(false);
    expect((await readRpc(second)).body.result?.resources?.[0].uri).toBe(
      MERCHANT_NATIVE_GUIDANCE_URI,
    );
    expect(instances).toHaveLength(2);
    expect(instances[0][0]).not.toBe(instances[1][0]);
    expect(instances[0][1]).not.toBe(instances[1][1]);
  });

  it.each(["userId", "clientId", "issuer"] as const)(
    "rejects a mismatched probe %s with the actual authenticated hook context",
    async (field) => {
      const logs = quietLogs();
      const response = await invoke(
        (server, ctx) => {
          const identity = { ...nativeRequestIdentity(ctx), [field]: "different-verified-probe" };
          createMerchantNativeConfigurator({
            principal: principal(),
            identity,
            binding,
            guidanceBody: guidance.MERCHANT_GUIDANCE_BODY,
          })(server, ctx);
        },
        "resources/read",
        { uri: MERCHANT_NATIVE_GUIDANCE_URI },
      );
      expect(response.status).toBe(500);
      const { raw, body } = await readRpc(response);
      expect(body.error).toBeDefined();
      expect(body.result).toBeUndefined();
      expect(raw + logs()).not.toContain("Authorized merchant agent guidance");
    },
  );

  it("requires explicit authenticated true even if a context method is corrupted", async () => {
    const logs = quietLogs();
    const response = await invoke(
      (server, ctx) => {
        const identity = nativeRequestIdentity(ctx);
        vi.spyOn(ctx, "isAuthenticated").mockReturnValue("truthy" as unknown as boolean);
        createMerchantNativeConfigurator({
          principal: principal(),
          identity,
          binding,
          guidanceBody: guidance.MERCHANT_GUIDANCE_BODY,
        })(server, ctx);
      },
      "initialize",
      initialize,
    );
    expect(response.status).toBe(500);
    const { body } = await readRpc(response);
    expect(body.error).toBeDefined();
    expect(logs()).not.toContain(SECRET);
  });

  it.each([
    ["resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }],
    ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT }],
  ] as const)(
    "rechecks role authorization inside a registered %s callback",
    async (method, params) => {
      const response = await invoke(
        (server, ctx) => {
          const scopedPrincipal = principal();
          createMerchantNativeConfigurator({
            principal: scopedPrincipal,
            identity: nativeRequestIdentity(ctx),
            binding,
            guidanceBody: guidance.MERCHANT_GUIDANCE_BODY,
          })(server, ctx);
          scopedPrincipal.staffRoles = [];
          scopedPrincipal.staffRole = null;
        },
        method,
        params,
      );
      const { raw, body } = await readRpc(response);
      expect(body.error).toBeDefined();
      expect(body.result).toBeUndefined();
      expect(raw).toContain("native_operation_unavailable");
      expect(raw).not.toContain("Authorized merchant agent guidance");
    },
  );

  it.each([
    ["resources/read", { uri: MERCHANT_NATIVE_GUIDANCE_URI }],
    ["prompts/get", { name: MERCHANT_NATIVE_GUIDANCE_PROMPT }],
  ] as const)(
    "rechecks resource binding inside a registered %s callback",
    async (method, params) => {
      const response = await invoke(
        (server, ctx) => {
          createMerchantNativeConfigurator({
            principal: principal(),
            identity: nativeRequestIdentity(ctx),
            binding,
            guidanceBody: guidance.MERCHANT_GUIDANCE_BODY,
          })(server, ctx);
          const claims = ctx.getClaims();
          vi.spyOn(ctx, "getClaims").mockReturnValue({
            ...claims,
            resource: "https://other.example/mcp",
          });
        },
        method,
        params,
      );
      const { raw, body } = await readRpc(response);
      expect(body.error).toBeDefined();
      expect(body.result).toBeUndefined();
      expect(raw).toContain("native_operation_unavailable");
    },
  );

  it("rejects oversized native guidance before initialization succeeds", async () => {
    quietLogs();
    const response = await invoke(
      (server, ctx) => {
        createMerchantNativeConfigurator({
          principal: principal(),
          identity: nativeRequestIdentity(ctx),
          binding,
          guidanceBody: "x".repeat(64 * 1024 + 1),
        })(server, ctx);
      },
      "initialize",
      initialize,
    );
    expect(response.status).toBe(500);
    const { raw, body } = await readRpc(response);
    expect(body.error).toBeDefined();
    expect(body.result).toBeUndefined();
    expect(raw.length).toBeLessThan(1024);
  });
});
