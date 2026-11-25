// @vitest-environment node
import Ajv from "ajv";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import productDetailTool from "@/lib/mcp/tools/admin-get-product-detail";
import * as admin from "@/lib/mcp/tools/_admin";
import { wrapTools } from "@/lib/mcp/_telemetry";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import {
  productDetailErrorSchema,
  productDetailSchema,
} from "@/lib/mcp/product-detail-contracts.server";
import {
  createDetailBoundary,
  DETAIL_PRIVATE,
  DETAIL_PRODUCT,
  type DetailRow,
} from "@/test/support/merchant-product-detail-boundary";

const h = vi.hoisted(() => ({
  user: vi.fn(),
  service: vi.fn(),
  roles: new Map<string, readonly string[]>(),
}));
// Only the external database boundary is replaced. The installed signed SDK,
// principal resolver, scoped policy, actual staff guard, handler, reader,
// readiness helper and output serializer all run.
vi.mock("@/lib/mcp/tools/_admin", async (original) => ({
  ...(await original<typeof import("@/lib/mcp/tools/_admin")>()),
  supabaseForUser: h.user,
  supabaseServiceRole: h.service,
}));

const NAME = "admin_get_product_detail";
const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://merchant-detail-tests.supabase.co/auth/v1";
const JWKS = ISSUER + "/.well-known/jwks.json";
const CLIENT = "merchant-detail-test-client";
const ADMIN = "44444444-4444-4444-8444-444444444441";
const SUPER_ADMIN = "44444444-4444-4444-8444-444444444442";
const MANAGER = "44444444-4444-4444-8444-444444444443";
const CUSTOMER = "44444444-4444-4444-8444-444444444444";
const MODERATOR = "44444444-4444-4444-8444-444444444445";
const TOURNAMENT_MANAGER = "44444444-4444-4444-8444-444444444446";
const roleCalls: Array<{ actor: string; role: string }> = [];
let boundary: ReturnType<typeof createDetailBoundary>;
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];
let revokeBeforeGuard = false;
let roleFailure = false;
const ajv = new Ajv({
  strict: true,
  allowUnionTypes: true,
  allErrors: true,
  validateFormats: false,
});

function callerClient(ctx: ToolContext): ReturnType<typeof admin.supabaseForUser> {
  const actor = ctx.getUserId();
  if (ctx.isAuthenticated() !== true || typeof actor !== "string" || !ctx.getToken())
    throw new Error("Expected the SDK verified actor");
  if (revokeBeforeGuard && h.user.mock.calls.length > 1) h.roles.set(actor, []);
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
      roleCalls.push({ actor, role: args._role });
      const reply = Promise.resolve(
        roleFailure
          ? { data: null, error: { message: DETAIL_PRIVATE } }
          : { data: h.roles.get(actor)?.includes(args._role) === true, error: null },
      );
      return Object.assign(reply, { abortSignal: (_signal: AbortSignal) => reply });
    },
    from(table: string) {
      expect(table).toBe("sessions");
      return hostQuery;
    },
  } as unknown as ReturnType<typeof admin.supabaseForUser>;
}
const wrapped = wrapTools([productDetailTool]);
const catalog = buildOmniRegistry([productDetailTool]);
const definition = defineMcp({
  name: "merchant-product-detail-test",
  title: "Merchant product detail contract test",
  version: "1.0.0",
  instructions: "Read-only isolated product detail checks.",
  metrics: false,
  tools: wrapped,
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
    kid: "merchant-detail-key",
    alg: "ES256",
    use: "sig",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === JWKS) return Response.json({ keys: [jwk] });
      throw new Error("Unexpected network request in detail test");
    }),
  );
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  boundary = createDetailBoundary();
  h.service.mockImplementation(
    () => boundary.client as unknown as ReturnType<typeof admin.supabaseServiceRole>,
  );
  h.user.mockImplementation(callerClient);
  h.roles.clear();
  h.roles.set(ADMIN, ["admin"]);
  h.roles.set(SUPER_ADMIN, ["super_admin"]);
  h.roles.set(MANAGER, ["store_manager"]);
  h.roles.set(MODERATOR, ["moderator"]);
  h.roles.set(TOURNAMENT_MANAGER, ["tournament_manager"]);
  roleCalls.length = 0;
  revokeBeforeGuard = false;
  roleFailure = false;
});
afterEach(() => {
  expect(boundary.writes).toEqual([]);
  expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(DETAIL_PRIVATE);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(DETAIL_PRIVATE);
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
    encode({ alg: "ES256", typ: "JWT", kid: "merchant-detail-key" }) +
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
const rpc = (access: string | undefined, method: string, params: unknown = {}) =>
  scoped.mcp({ request: request(access, method, params) });
const call = (access: string | undefined, args: unknown = { product_id: DETAIL_PRODUCT }) =>
  rpc(access, "tools/call", { name: NAME, arguments: args });
async function payload(response: Response): Promise<unknown> {
  const raw = await response.text();
  const event = raw.split(/\r?\n/).find((line) => line.startsWith("data:"));
  return JSON.parse(event ? event.slice(5).trim() : raw);
}
const wireResult = z.object({
  result: z.object({
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
  }),
});
const listedTool = z.object({
  name: z.string(),
  outputSchema: z.record(z.unknown()).optional(),
});
const wireListing = z.object({ result: z.object({ tools: z.array(listedTool) }) });
// This isolated definition has only the product-detail tool. When role filtering
// leaves no tools, the installed SDK never registers tools/list or tools/call.
// Assert its actual JSON-RPC refusal, without treating an error as an empty list
// or manufacturing a successful CallToolResult.
const wireMethodNotFound = z
  .object({
    jsonrpc: z.literal("2.0"),
    id: z.literal(1),
    error: z.object({ code: z.literal(-32601), message: z.literal("Method not found") }).strict(),
  })
  .strict();
async function unavailableToolMethod(response: Response) {
  expect(response.status).toBe(200);
  const reply = wireMethodNotFound.parse(await payload(response));
  expect(JSON.stringify(reply)).not.toContain(DETAIL_PRIVATE);
}
async function result(response: Response) {
  expect(response.status).toBe(200);
  return wireResult.parse(await payload(response)).result;
}
async function safeFailure(response: Response, code: string) {
  const reply = await result(response);
  expect(reply.isError).toBe(true);
  const content = z
    .object({ error: productDetailErrorSchema })
    .strict()
    .parse(reply.structuredContent);
  expect(content.error.code).toBe(code);
  expect(JSON.stringify(reply)).not.toContain(DETAIL_PRIVATE);
  return content.error;
}

describe("real signed SDK merchant product detail", () => {
  it("retains exactly the existing store audience and a required concrete detail schema", async () => {
    expect(catalog).toHaveLength(1);
    expect(catalog[0]).toMatchObject({
      name: NAME,
      access: "staff",
      audience: ["admin", "super_admin", "store_manager"],
      read_only: true,
      authority:
        "requireStaff(ctx, STORE_ROLES) or store-order-ops guardStore; elevated modes still require their own checks",
      source: "registered_handler",
    });
    const access = await token(MANAGER);
    const response = await rpc(access, "tools/list");
    expect(response.status).toBe(200);
    const tools = wireListing.parse(await payload(response)).result.tools;
    expect(tools.map((tool) => tool.name)).toEqual([NAME]);
    const schema = tools[0].outputSchema;
    expect(schema).toMatchObject({
      type: "object",
      required: ["detail"],
      properties: {
        detail: {
          type: "object",
          additionalProperties: false,
          required: expect.arrayContaining(["product", "readiness", "evidence"]),
        },
      },
    });
    const checked = z
      .object({ properties: z.object({ detail: z.object({ properties: z.record(z.unknown()) }) }) })
      .parse(schema);
    expect(checked.properties.detail.properties.product).toMatchObject({
      type: "object",
      additionalProperties: false,
      properties: {
        product_images: {
          type: "array",
          maxItems: 1000,
          items: { type: "object", additionalProperties: false },
        },
        product_variants: {
          type: "array",
          maxItems: 1000,
          items: { type: "object", additionalProperties: false },
        },
        metadata: { type: "object", additionalProperties: false },
      },
    });
    expect(h.service).not.toHaveBeenCalled();
    const companion = await scoped.list({
      request: new Request("https://ilwirsports.app/.mcp/list-tools", {
        headers: { authorization: "Bearer " + access },
      }),
    });
    expect(companion.status).toBe(200);
    const listed = z.object({ tools: z.array(listedTool) }).parse(await companion.json());
    expect(listed.tools.map((tool) => tool.name)).toEqual([NAME]);
    expect(listed.tools[0].outputSchema).toEqual(schema);
  });
  it.each([
    [ADMIN, "admin"],
    [SUPER_ADMIN, "super_admin"],
    [MANAGER, "store_manager"],
  ] as const)(
    "runs the real guarded reader for %s/%s and validates the serialized output",
    async (actor, role) => {
      const access = await token(actor);
      const listing = wireListing.parse(await payload(await rpc(access, "tools/list"))).result
        .tools;
      const schema = listing[0].outputSchema;
      if (!schema) throw new Error("Expected the advertised detail schema");
      const reply = await result(await call(access));
      expect(reply.isError).not.toBe(true);
      const output = z
        .object({ detail: productDetailSchema })
        .strict()
        .parse(reply.structuredContent);
      expect(output.detail.product.id).toBe(DETAIL_PRODUCT);
      expect(output.detail.readiness).toMatchObject({
        stock_total: 4,
        has_price: true,
        in_stock: true,
      });
      expect(output.detail.evidence).toMatchObject({
        consistency: "sequential_reads",
        parent_rechecked: true,
      });
      expect(ajv.compile(schema)(reply.structuredContent)).toBe(true);
      expect(ajv.compile(schema)({})).toBe(false);
      expect(
        ajv.compile(schema)({ detail: { ...output.detail, private_note: DETAIL_PRIVATE } }),
      ).toBe(false);
      expect(JSON.stringify(reply)).not.toContain(DETAIL_PRIVATE);
      expect(h.service).toHaveBeenCalledOnce();
      expect(roleCalls).toContainEqual({ actor, role });
      expect(roleCalls.every((entry) => entry.actor === actor)).toBe(true);
      expect(boundary.reads.filter((entry) => entry.table === "products")).toHaveLength(2);
    },
  );
  it("serializes FREE digital/current-asset evidence through the same real path", async () => {
    Object.assign(boundary.tables.products[0], {
      product_kind: "digital_download",
      billing_model: "free",
      price_cents: 0,
      currency: "myr",
    });
    boundary.tables.product_variants = [];
    const reply = await result(await call(await token(MANAGER)));
    expect(reply.isError).not.toBe(true);
    const detail = z.object({ detail: productDetailSchema }).parse(reply.structuredContent).detail;
    expect(detail.readiness).toMatchObject({
      stock_total: 0,
      has_price: true,
      has_digital_asset: true,
      in_stock: true,
    });
    expect(detail.evidence).toMatchObject({ current_asset: "present", current_asset_count: 1 });
    expect(JSON.stringify(reply)).not.toContain(DETAIL_PRIVATE);
  });
  it.each([CUSTOMER, MODERATOR, TOURNAMENT_MANAGER])(
    "hides the tool and denies a known-name guess for %s",
    async (actor) => {
      const access = await token(actor);
      await unavailableToolMethod(await rpc(access, "tools/list"));
      const companion = await scoped.list({
        request: new Request("https://ilwirsports.app/.mcp/list-tools", {
          headers: { authorization: "Bearer " + access },
        }),
      });
      expect(companion.status).toBe(200);
      const listed = z.object({ tools: z.array(listedTool) }).parse(await companion.json()).tools;
      expect(listed).toEqual([]);
      await unavailableToolMethod(await call(access));
      expect(h.service).not.toHaveBeenCalled();
      expect(boundary.reads).toEqual([]);
    },
  );
  it("does not cache store authority after discovery", async () => {
    const access = await token(MANAGER);
    expect(
      wireListing
        .parse(await payload(await rpc(access, "tools/list")))
        .result.tools.map((tool) => tool.name),
    ).toEqual([NAME]);
    h.roles.set(MANAGER, []);
    await unavailableToolMethod(await call(access));
    expect(h.service).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it("retains the actual handler's staff guard when role loss occurs after principal resolution", async () => {
    revokeBeforeGuard = true;
    await safeFailure(await call(await token(MANAGER)), "forbidden");
    expect(h.user.mock.calls.length).toBeGreaterThan(1);
    expect(h.service).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it("refuses role-backend failure before any privileged product read", async () => {
    roleFailure = true;
    const response = await call(await token(ADMIN));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await payload(response))).not.toContain(DETAIL_PRIVATE);
    expect(h.service).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it("verifies real bearer signatures, issuer and expiry before principal or product work", async () => {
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
    }
    expect(h.user).not.toHaveBeenCalled();
    expect(h.service).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it("rejects a signed other-resource token before any role or product access", async () => {
    const response = await call(await token(ADMIN, { resource: "https://other.example/mcp" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect(await payload(response)).toMatchObject({ error: "resource_binding_required" });
    expect(h.user).not.toHaveBeenCalled();
    expect(h.service).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it.each([
    {},
    { product_id: null },
    { product_id: "invalid" },
    { product_id: DETAIL_PRODUCT + "\n" },
  ])("rejects invalid declared input %j before a service-role read", async (args) => {
    const reply = await result(await call(await token(MANAGER), args));
    expect(reply.isError).toBe(true);
    expect(h.service).not.toHaveBeenCalled();
    expect(boundary.reads).toEqual([]);
  });
  it("distinguishes verified absence from malformed and failed parent reads", async () => {
    const access = await token(MANAGER);
    boundary.tables.products = [];
    await safeFailure(await call(access), "not_found");
    boundary.controls.products = { response: { data: [], error: false, count: 0 } };
    await safeFailure(await call(access), "read_incomplete");
    boundary.controls.products = { throws: true };
    await safeFailure(await call(access), "read_failed");
  });
  it("refuses partial children and never publishes a fabricated zero-stock detail", async () => {
    boundary.controls.product_variants = { response: { data: [], error: null, count: 1 } };
    await safeFailure(await call(await token(MANAGER)), "read_incomplete");
  });
  it("returns a safe asset failure without private storage/error data", async () => {
    boundary.tables.products[0].product_kind = "digital_download";
    boundary.controls.product_digital_assets = { throws: true };
    await safeFailure(await call(await token(MANAGER)), "asset_check_failed");
  });
  it("refuses a changed final parent receipt through the real SDK serializer", async () => {
    boundary.controls.products = {
      respond: (read, selected, count) => ({
        data: selected.map((row: DetailRow) =>
          read.attempt === 2 ? { ...row, title: "Changed" } : row,
        ),
        error: null,
        count,
      }),
    };
    await safeFailure(await call(await token(MANAGER)), "read_incomplete");
  });
  it("keeps concurrent verified actors distinct while using the same canonical reader", async () => {
    const actors = [ADMIN, MANAGER] as const;
    const replies = await Promise.all(
      actors.map(async (actor) => result(await call(await token(actor)))),
    );
    for (const reply of replies) {
      expect(reply.isError).not.toBe(true);
      expect(
        z.object({ detail: productDetailSchema }).parse(reply.structuredContent).detail.product.id,
      ).toBe(DETAIL_PRODUCT);
    }
    expect(new Set(roleCalls.map((entry) => entry.actor))).toEqual(new Set(actors));
    expect(h.service).toHaveBeenCalledTimes(2);
  });
});
