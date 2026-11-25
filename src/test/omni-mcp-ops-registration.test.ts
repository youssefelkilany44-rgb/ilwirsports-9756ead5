// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import mcp from "@/lib/mcp/index";
import { agent5OperationsModule } from "@/lib/mcp/domains/agent5-operations";
import { omniRegisteredSnapshot, visibleOmniDefinition } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import releaseStatusTool from "@/lib/mcp/tools/store-get-release-status";
import * as admin from "@/lib/mcp/tools/_admin";
import * as metadata from "@/lib/store-release-status.server";
import { releaseStatusSchema } from "@/lib/store-release-status";

const NAME = "store_get_release_status";
const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://ops-registration.example.supabase.co/auth/v1";
const CLIENT = "ops-registration-test";
const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const MANAGER = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const SUPER_ADMIN = "44444444-4444-4444-8444-444444444444";
const MODERATOR = "55555555-5555-4555-8555-555555555555";
const roleRows = new Map<string, readonly string[]>();
const roleCalls: Array<{ actor: string; role: string }> = [];
const metadataRead = vi.spyOn(metadata, "readStoreReleaseStatus");
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];

function abortable<T>(data: T) {
  const reply = Promise.resolve({ data, error: null });
  return Object.assign(reply, { abortSignal: (_signal: AbortSignal) => reply });
}

// Only the external caller-scoped database transport is replaced. The actual
// SDK, principal resolver, staff guard, telemetry wrapper and metadata reader run.
function roleClient(ctx: ToolContext): ReturnType<typeof admin.supabaseForUser> {
  const actor = ctx.getUserId();
  if (ctx.isAuthenticated() !== true || typeof actor !== "string" || !ctx.getToken()) {
    throw new Error("Expected the SDK verified request context");
  }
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
      if (typeof args._role !== "string") throw new Error("Expected an exact role");
      roleCalls.push({ actor, role: args._role });
      return abortable(roleRows.get(actor)?.includes(args._role) === true);
    },
    from(table: string) {
      expect(table).toBe("sessions");
      return hostQuery;
    },
  } as unknown as ReturnType<typeof admin.supabaseForUser>;
}

const catalog = omniRegisteredSnapshot();
const server = defineMcp({
  ...mcp,
  metrics: false,
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: ISSUER + "/.well-known/jwks.json",
  }),
});
const scoped = createOmniScopedTransport(server, catalog, {
  binding: { resource: RESOURCE, exclusiveClients: [CLIENT] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});

beforeAll(async () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.spyOn(admin, "supabaseForUser").mockImplementation(roleClient);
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
    kid: "ops-registration-key",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === ISSUER + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
      throw new Error("External network is disabled in the registration test");
    }),
  );
});
beforeEach(() => {
  roleCalls.length = 0;
  metadataRead.mockClear();
  roleRows.clear();
  roleRows.set(MANAGER, ["store_manager"]);
  roleRows.set(ADMIN, ["admin"]);
  roleRows.set(SUPER_ADMIN, ["super_admin"]);
  roleRows.set(MODERATOR, ["moderator"]);
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function token(actor: string, extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input =
    encode({ alg: "ES256", typ: "JWT", kid: "ops-registration-key" }) +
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
  return input + "." + Buffer.from(signature).toString("base64url");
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
const invoke = (access: string | undefined, method: string, params: unknown = {}) =>
  scoped.mcp({ request: request(access, method, params) });
async function body(response: Response): Promise<unknown> {
  const raw = await response.text();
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
const listedTool = z
  .object({ name: z.string(), outputSchema: z.unknown().optional() })
  .passthrough();
const rawListing = z.object({ result: z.object({ tools: z.array(listedTool) }) });
const callResult = z.object({
  result: z.object({ isError: z.boolean().optional(), structuredContent: z.unknown().optional() }),
});

describe("Agent05 operations in the canonical runtime registry", () => {
  it("registers exactly one actual tool and one explicit policy with the same tool identity", () => {
    expect(mcp.tools.filter((tool) => tool.name === NAME)).toHaveLength(1);
    expect(catalog.filter((tool) => tool.name === NAME)).toEqual([
      expect.objectContaining({
        name: NAME,
        domain: "merchant",
        access: "staff",
        source: "registered_handler",
        audience: ["store_manager", "admin", "super_admin"],
        authority: "handler",
        read_only: true,
        idempotent: true,
        risk: "read",
        confirmation: "none",
        idempotency: "read_only",
      }),
    ]);
    expect(agent5OperationsModule.tools.filter((entry) => entry.tool.name === NAME)).toHaveLength(
      1,
    );
    expect(visibleOmniDefinition(NAME, { authenticated: true, staffRole: "store_manager" })).toBe(
      releaseStatusTool,
    );
    const names = mcp.tools.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    expect(catalog.map((tool) => tool.name)).toEqual(names);
  });

  it("publishes the concrete contract once in signed SDK raw and companion discovery", async () => {
    const access = await token(MANAGER);
    const raw = await invoke(access, "tools/list");
    expect(raw.status).toBe(200);
    const entries = rawListing
      .parse(await body(raw))
      .result.tools.filter((tool) => tool.name === NAME);
    expect(entries).toHaveLength(1);
    expect(entries[0].outputSchema).toMatchObject({
      type: "object",
      required: ["result"],
      properties: {
        result: {
          type: "object",
          additionalProperties: false,
          required: expect.arrayContaining([
            "evidence_scope",
            "commit",
            "source_snapshot",
            "evidence_limits",
          ]),
        },
      },
    });
    const companion = await scoped.list({
      request: new Request("https://ilwirsports.app/.mcp/list-tools", {
        headers: { authorization: "Bearer " + access },
      }),
    });
    expect(companion.status).toBe(200);
    const listed = z.object({ tools: z.array(listedTool) }).parse(await companion.json());
    expect(listed.tools.filter((tool) => tool.name === NAME)).toHaveLength(1);
    expect(listed.tools.find((tool) => tool.name === NAME)?.outputSchema).toMatchObject({
      properties: { result: { type: "object", additionalProperties: false } },
    });
    expect(metadataRead).not.toHaveBeenCalled();
  });

  it.each([
    [MANAGER, "store_manager"],
    [ADMIN, "admin"],
    [SUPER_ADMIN, "super_admin"],
  ] as const)(
    "executes the registered metadata reader for verified actor %s with role %s",
    async (actor, role) => {
      const response = await invoke(await token(actor), "tools/call", {
        name: NAME,
        arguments: {},
      });
      expect(response.status).toBe(200);
      const result = callResult.parse(await body(response)).result;
      expect(result.isError).not.toBe(true);
      const parsed = z
        .object({ result: releaseStatusSchema })
        .strict()
        .parse(result.structuredContent);
      expect(parsed.result.evidence_scope).toBe("build_metadata_from_executing_handler");
      expect(parsed.result.evidence_limits).toMatchObject({
        metadata_freshness: "not_independently_verified",
        deployment: "not_observed",
        remote_main: "not_observed",
        database_migrations: "not_checked",
      });
      expect(metadataRead).toHaveBeenCalledOnce();
      expect(roleCalls).toContainEqual({ actor, role });
      expect(roleCalls.every((call) => call.actor === actor)).toBe(true);
    },
  );

  it("hides the tool from customers and other staff and denies direct known-name guesses", async () => {
    for (const actor of [CUSTOMER, MODERATOR]) {
      const access = await token(actor);
      const listing = await invoke(access, "tools/list");
      expect(listing.status).toBe(200);
      expect(
        rawListing.parse(await body(listing)).result.tools.map((tool) => tool.name),
      ).not.toContain(NAME);
      const denied = callResult.parse(
        await body(await invoke(access, "tools/call", { name: NAME, arguments: {} })),
      );
      expect(denied.result.isError).toBe(true);
      expect(denied.result.structuredContent).toBeUndefined();
    }
    expect(metadataRead).not.toHaveBeenCalled();
  });

  it("rechecks current roles after discovery before a later read", async () => {
    const access = await token(MANAGER);
    const listing = await invoke(access, "tools/list");
    expect(rawListing.parse(await body(listing)).result.tools.map((tool) => tool.name)).toContain(
      NAME,
    );
    roleRows.set(MANAGER, []);
    const denied = callResult.parse(
      await body(await invoke(access, "tools/call", { name: NAME, arguments: {} })),
    );
    expect(denied.result.isError).toBe(true);
    expect(denied.result.structuredContent).toBeUndefined();
    expect(metadataRead).not.toHaveBeenCalled();
  });

  it("rejects absent auth and a signed token bound to another resource before metadata access", async () => {
    expect((await invoke(undefined, "tools/list")).status).toBe(401);
    const response = await invoke(
      await token(ADMIN, { resource: "https://other.example/mcp" }),
      "tools/list",
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect(metadataRead).not.toHaveBeenCalled();
    expect(roleCalls).toEqual([]);
  });
});
