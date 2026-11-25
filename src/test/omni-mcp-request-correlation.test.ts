// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import { MCP_TOOL_DEADLINE_MS, wrapTool } from "@/lib/mcp/_telemetry";
import { merchantFailure, privateMerchantResponse } from "@/lib/mcp/merchant-response";
import {
  continueAfterResponse,
  getRequestDiagnosticId,
  runWithRequestContext,
} from "@/lib/worker-request-context.server";
import server from "@/server";

const state = vi.hoisted(() => ({
  dispatch: vi.fn(),
  work: vi.fn(),
  insert: vi.fn(),
  seen: new Map<string, string | null>(),
}));
vi.mock("@tanstack/react-start/server-entry", () => ({
  default: { fetch: (request: Request) => state.dispatch(request) },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ insert: (row: unknown) => state.insert(row) }) }),
}));
vi.mock("@/lib/error-capture", () => ({ consumeLastCapturedError: () => null }));
vi.mock("@/lib/error-page", () => ({ renderErrorPage: () => "<html>error</html>" }));
vi.mock("@/lib/error-reporter.server", () => ({
  reportServerError: async () => undefined,
  toReport: () => ({ message: "Synthetic failure", stack: "" }),
}));
vi.mock("@/lib/server-fn-debug", () => ({ recordServerFnFailure: () => undefined }));
vi.mock("@/lib/tanstack-version-check", () => ({
  tanstackVersions: {},
  getTanstackMinorMismatch: () => null,
  getTanstackRuntimePreflight: () => ({ ok: true }),
}));
vi.mock("@/lib/ssr-error-sanitizer", () => ({
  sanitizeSsrHtmlResponse: async (response: Response) => response,
}));
vi.mock("@/lib/client-only-shell-guard", () => ({
  guardClientOnlyShell: async (_path: string, _refetch: unknown, response: Response) => response,
}));

const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://correlation-test.supabase.co/auth/v1";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const INPUT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const OUTER_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const PRIVATE = "Bearer PRIVATE_DATABASE_ERROR person@example.invalid";
const HEADER = "x-ilwir-mcp-request-id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
let key: webcrypto.CryptoKeyPair;
let jwk: Record<string, unknown>;
const tool = wrapTool(
  defineTool({
    name: "echo",
    title: "Synthetic correlation echo",
    description: "Read-only isolated request correlation fixture.",
    inputSchema: { text: z.string() },
    outputSchema: { result: z.object({ ok: z.literal(true) }).strict() },
    annotations: { readOnlyHint: true },
    handler: async (input) => {
      state.seen.set(input.text, getRequestDiagnosticId());
      await state.work(input.text);
      return {
        content: [{ type: "text" as const, text: "Unchanged synthetic response" }],
        structuredContent: { result: { ok: true as const } },
      };
    },
  }),
);
const mcp = defineMcp({
  name: "request-correlation-test",
  title: "Request correlation test",
  version: "1.0.0",
  metrics: false,
  instructions: "Synthetic signed SDK requests only; no real account or business action.",
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: ISSUER + "/.well-known/jwks.json",
  }),
  tools: [tool],
});
const scoped = createOmniScopedTransport(mcp, buildOmniRegistry([tool]), {
  resolve: async (ctx) => ({
    authenticated: ctx.isAuthenticated(),
    staffRole: null,
    staffRoles: [],
    isHost: false,
  }),
  binding: { resource: RESOURCE, exclusiveClients: [] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
async function token(extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body =
    encode({ alg: "ES256", typ: "JWT", kid: "request-correlation-key" }) +
    "." +
    encode({
      sub: USER,
      iss: ISSUER,
      aud: "authenticated",
      client_id: "synthetic-correlation-client",
      resource: RESOURCE,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
      ...extra,
    });
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    Buffer.from(body),
  );
  return body + "." + Buffer.from(signature).toString("base64url");
}
function request(text: string, access?: string) {
  return new Request(RESOURCE, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      [HEADER]: INPUT_ID,
      "x-request-id": INPUT_ID,
      ...(access ? { authorization: "Bearer " + access } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: INPUT_ID,
      method: "tools/call",
      params: { name: "echo", arguments: { text } },
    }),
  });
}
async function payload(response: Response) {
  const raw = await response.text();
  return JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
}
function diagnostics(event = "[ilwir-mcp] telemetry_write_failed"): Array<Record<string, unknown>> {
  return vi
    .mocked(console.warn)
    .mock.calls.flatMap(([name, value]) =>
      name === event && value && typeof value === "object" && !Array.isArray(value)
        ? [value as Record<string, unknown>]
        : [],
    );
}
function assertPrivateDiagnostics(access?: string) {
  const serialized = JSON.stringify(vi.mocked(console.warn).mock.calls);
  for (const secret of [
    USER,
    INPUT_ID,
    PRIVATE,
    "PRIVATE_DATABASE_ERROR",
    "synthetic-correlation-client",
    access,
  ]) {
    if (secret) expect(serialized).not.toContain(secret);
  }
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
    kid: "request-correlation-key",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === ISSUER + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
      throw new Error("No external network is allowed in this test");
    }),
  );
});
beforeEach(() => {
  vi.clearAllMocks();
  state.seen.clear();
  state.work.mockReset().mockResolvedValue(undefined);
  state.insert.mockReset().mockResolvedValue({ error: { message: PRIVATE } });
  state.dispatch.mockReset().mockImplementation((req: Request) => scoped.mcp({ request: req }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-correlation-test-key");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => vi.unstubAllGlobals());

describe("request-local ID and continuation compatibility", () => {
  it("has no identifier outside a scope and keeps no-waitUntil continuation unsupported", () => {
    expect(getRequestDiagnosticId()).toBeNull();
    runWithRequestContext(undefined, () => {
      expect(getRequestDiagnosticId()).toMatch(UUID);
      expect(continueAfterResponse(Promise.resolve())).toBe("unsupported");
    });
    expect(getRequestDiagnosticId()).toBeNull();
  });

  it("isolates nested contexts and does not borrow an outer continuation receiver", () => {
    const receiver = vi.fn();
    runWithRequestContext(
      receiver,
      () => {
        expect(getRequestDiagnosticId()).toBe(OUTER_ID);
        runWithRequestContext(undefined, () => {
          expect(getRequestDiagnosticId()).toMatch(UUID);
          expect(getRequestDiagnosticId()).not.toBe(OUTER_ID);
          expect(continueAfterResponse(Promise.resolve())).toBe("unsupported");
        });
        expect(getRequestDiagnosticId()).toBe(OUTER_ID);
        expect(continueAfterResponse(Promise.resolve())).toBe("registered");
      },
      { diagnosticId: OUTER_ID },
    );
    expect(receiver).toHaveBeenCalledTimes(1);
    expect(getRequestDiagnosticId()).toBeNull();
  });

  it("replaces malformed internal ID options without reflecting private text", () => {
    runWithRequestContext(
      null,
      () => {
        expect(getRequestDiagnosticId()).toMatch(UUID);
        expect(getRequestDiagnosticId()).not.toBe(PRIVATE);
      },
      { diagnosticId: PRIVATE },
    );
  });

  it("retains standalone failure body/header correlation outside a request", async () => {
    const response = merchantFailure(503, "principal_unavailable");
    expect(response.headers.get(HEADER)).toMatch(UUID);
    expect((await response.json()).request_id).toBe(response.headers.get(HEADER));
    expect(getRequestDiagnosticId()).toBeNull();
  });

  it("preserves exact stream bytes, status, challenge and CORS with the request ID", async () => {
    const bytes = "data: unchanged\n\n";
    const response = runWithRequestContext(
      undefined,
      () =>
        privateMerchantResponse(
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(bytes));
                controller.close();
              },
            }),
            {
              status: 401,
              headers: {
                "content-type": "text/event-stream",
                "www-authenticate": "Bearer test-challenge",
                "access-control-allow-origin": "*",
                [HEADER]: INPUT_ID,
              },
            },
          ),
        ),
      { diagnosticId: OUTER_ID },
    );
    expect(response.headers.get(HEADER)).toBe(OUTER_ID);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer test-challenge");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.text()).toBe(bytes);
  });
});

describe("actual server wrapper and signed scoped SDK correlation", () => {
  it("keeps two overlapped requests distinct through out-of-order completion", async () => {
    const a = deferred<void>(),
      b = deferred<void>(),
      entered = deferred<void>();
    state.work.mockImplementation((label: string) => {
      if (state.seen.size === 2) entered.resolve();
      return label === "a" ? a.promise : b.promise;
    });
    const access = await token();
    const pendingA = server.fetch(request("a", access), {}, {});
    const pendingB = server.fetch(request("b", access), {}, {});
    await entered.promise;
    b.resolve();
    const responseB = await pendingB;
    const bodyB = await payload(responseB);
    expect(bodyB.result.structuredContent).toEqual({ result: { ok: true } });
    expect(state.insert).toHaveBeenCalledTimes(1);
    a.resolve();
    const responseA = await pendingA;
    const bodyA = await payload(responseA);
    expect(bodyA.result.structuredContent).toEqual({ result: { ok: true } });
    expect(state.insert).toHaveBeenCalledTimes(2);
    const idA = responseA.headers.get(HEADER),
      idB = responseB.headers.get(HEADER);
    expect(idA).toMatch(UUID);
    expect(idB).toMatch(UUID);
    expect(idA).not.toBe(idB);
    expect(idA).not.toBe(INPUT_ID);
    expect(idB).not.toBe(INPUT_ID);
    expect(state.seen.get("a")).toBe(idA);
    expect(state.seen.get("b")).toBe(idB);
    expect(diagnostics().map((value) => value.request_id)).toEqual([idB, idA]);
    expect(getRequestDiagnosticId()).toBeNull();
    assertPrivateDiagnostics(access);
  });

  it("preserves SDK authentication rejection before handler or persistence access", async () => {
    const response = await server.fetch(request("no-auth"), {}, {});
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    expect(response.headers.get(HEADER)).toMatch(UUID);
    expect(response.headers.get(HEADER)).not.toBe(INPUT_ID);
    expect(state.work).not.toHaveBeenCalled();
    expect(state.insert).not.toHaveBeenCalled();
    expect(diagnostics("[ilwir-mcp] request_failed")).toEqual([
      { request_id: response.headers.get(HEADER), status: 401, recovery: "refresh_or_authorize" },
    ]);
    assertPrivateDiagnostics();
  });

  it("joins a resource-binding failure body, header and HTTP diagnostic", async () => {
    const access = await token({ resource: "https://other.invalid/mcp" });
    const response = await server.fetch(request("wrong-resource", access), {}, {});
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect((await response.json()).request_id).toBe(response.headers.get(HEADER));
    expect(diagnostics("[ilwir-mcp] request_failed")[0]?.request_id).toBe(
      response.headers.get(HEADER),
    );
    expect(diagnostics("[ilwir-mcp] request_failed")[0]).toMatchObject({
      status: 401,
      recovery: "refresh_or_authorize",
    });
    expect(state.work).not.toHaveBeenCalled();
    assertPrivateDiagnostics(access);
  });

  it("keeps a timed-out request's late persistence diagnostic bound to its original ID", async () => {
    const a = deferred<void>(),
      b = deferred<void>(),
      enteredA = deferred<void>(),
      enteredB = deferred<void>();
    const lateInsert = deferred<unknown>();
    state.work.mockImplementation((label: string) => {
      if (label === "slow-a") {
        enteredA.resolve();
        return a.promise;
      }
      enteredB.resolve();
      return b.promise;
    });
    state.insert
      .mockReturnValueOnce(lateInsert.promise)
      .mockResolvedValue({ error: { message: PRIVATE } });
    const access = await token();
    vi.useFakeTimers();
    const pendingA = server.fetch(request("slow-a", access), {}, {});
    await enteredA.promise;
    await vi.advanceTimersByTimeAsync(MCP_TOOL_DEADLINE_MS + 1);
    const responseA = await pendingA;
    const idA = responseA.headers.get(HEADER);
    expect((await payload(responseA)).result.structuredContent.error.code).toBe("timeout");
    const pendingB = server.fetch(request("b", access), {}, {});
    await enteredB.promise;
    lateInsert.resolve({ error: { message: PRIVATE } });
    await vi.advanceTimersByTimeAsync(0);
    expect(diagnostics()[0]?.request_id).toBe(idA);
    b.resolve();
    const responseB = await pendingB;
    expect((await payload(responseB)).result.structuredContent).toEqual({ result: { ok: true } });
    const idB = responseB.headers.get(HEADER);
    expect(idB).not.toBe(idA);
    expect(diagnostics().map((value) => value.request_id)).toEqual([idA, idB]);
    a.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(diagnostics()).toHaveLength(2);
    expect(state.insert).toHaveBeenCalledTimes(2);
    expect(getRequestDiagnosticId()).toBeNull();
    assertPrivateDiagnostics(access);
  });
});
