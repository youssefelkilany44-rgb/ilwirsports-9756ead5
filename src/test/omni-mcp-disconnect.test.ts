// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disconnectMcp } from "@/lib/mcp-connect.functions";
import { parseMcpDisconnectInput } from "@/lib/mcp-disconnect";
import { revokeCurrentUserMcpGrants } from "@/lib/mcp-disconnect.server";

// Execute the real generated auth middleware and the real server-function
// handler. Only the framework dispatch and Supabase signature-verifier boundary
// are replaced; this suite is not a new cryptographic or live-provider proof.
type Context = { userId: string; claims: unknown };
type Middleware = (args: {
  next: (args: { context: Context }) => Promise<unknown>;
}) => Promise<unknown>;
type Handler = (args: { context: Context; data: unknown }) => Promise<unknown>;
interface FunctionChain {
  middleware(steps: Middleware[]): FunctionChain;
  inputValidator(parser: (data: unknown) => unknown): FunctionChain;
  handler(handler: Handler): (args: { data: unknown }) => Promise<unknown>;
}
const boundary = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getClaims: vi.fn(),
  createClient: vi.fn(),
  setSession: vi.fn(),
  listGrants: vi.fn(),
  revokeGrant: vi.fn(),
  adminAccess: vi.fn(),
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => boundary.getRequest() }));
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ server: (handler: Middleware) => handler }),
  createServerFn: () => {
    let steps: Middleware[] = [];
    let parse: (data: unknown) => unknown = (data) => data;
    const chain: FunctionChain = {
      middleware: (value) => {
        steps = value;
        return chain;
      },
      inputValidator: (value) => {
        parse = value;
        return chain;
      },
      handler:
        (handler) =>
        async ({ data }) => {
          const parsed = parse(data);
          const run = async (index: number, context?: Context): Promise<unknown> => {
            if (index === steps.length) {
              if (!context) throw new Error("Verified middleware context is required");
              return handler({ context, data: parsed });
            }
            return steps[index]({ next: ({ context: verified }) => run(index + 1, verified) });
          };
          return run(0);
        },
    };
    return chain;
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => {
    boundary.createClient(...args);
    return {
      auth: {
        getClaims: boundary.getClaims,
        setSession: boundary.setSession,
        oauth: { listGrants: boundary.listGrants, revokeGrant: boundary.revokeGrant },
      },
    };
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    boundary.adminAccess();
    throw new Error("The service client must not revoke user grants");
  },
}));

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const CLIENT_A = "11111111-1111-4111-8111-111111111111";
const CLIENT_B = "22222222-2222-4222-8222-222222222222";
const CLIENT_C = "33333333-3333-4333-8333-333333333333";
const TOKEN_A = "synthetic-verified-user-a";
const TOKEN_B = "synthetic-verified-user-b";
const PRIVATE = "PRIVATE_PROVIDER_TOKEN_AND_DETAIL";
const PUBLISHABLE_KEY = "synthetic-publishable-key";
const ENDPOINT = "https://synthetic.invalid/auth/v1/user/oauth/grants";
const requests = new AsyncLocalStorage<Request>();
type Call = {
  url: URL;
  method: string;
  headers: Headers;
  redirect?: RequestRedirect;
  cache?: RequestCache;
};
let calls: Call[];
let replies: Array<Response | Error>;
const providerFetch = vi.fn<typeof fetch>();

function grant(id = CLIENT_A) {
  return {
    client: { id },
    scopes: ["openid", "profile"],
    granted_at: "2026-11-25T00:00:00.123456789Z",
  };
}
function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  const responseHeaders = new Headers(headers);
  if (!responseHeaders.has("content-type")) responseHeaders.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}
function acknowledged() {
  return new Response(null, { status: 204 });
}
function recordCall(input: RequestInfo | URL, init?: RequestInit): Call {
  const call = {
    url: new URL(input instanceof Request ? input.url : input.toString()),
    method: init?.method ?? "GET",
    headers: new Headers(init?.headers),
    redirect: init?.redirect,
    cache: init?.cache,
  };
  calls.push(call);
  return call;
}
function run(expectedUserId = USER_A, token: string | null = TOKEN_A) {
  const request = new Request("https://ilwirsports.app/_serverFn/disconnect", {
    method: "POST",
    headers: token === null ? {} : { Authorization: `Bearer ${token}` },
  });
  return requests.run(request, () => disconnectMcp({ data: { expectedUserId } }));
}
function failOnAbort(signal?: AbortSignal | null): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const fail = () => reject(new Error(PRIVATE));
    if (signal?.aborted) fail();
    else signal?.addEventListener("abort", fail, { once: true });
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "MUST_NOT_USE_SERVICE_ROLE");
  calls = [];
  replies = [json([grant()]), acknowledged(), json([])];
  boundary.getRequest.mockImplementation(() => requests.getStore());
  boundary.getClaims.mockImplementation(async (token: string) => {
    const sub = token === TOKEN_A ? USER_A : token === TOKEN_B ? USER_B : null;
    return sub
      ? { data: { claims: { sub, role: "authenticated" } }, error: null }
      : { data: null, error: { message: PRIVATE } };
  });
  providerFetch.mockImplementation(async (input, init) => {
    recordCall(input, init);
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    if (!reply) throw new Error("Unexpected provider request");
    return reply;
  });
  vi.stubGlobal("fetch", providerFetch);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("provider-backed current-user grant revocation", () => {
  it("uses the verified caller and only provider-listed clients, with 204 receipts and readback", async () => {
    replies = [
      json([
        grant(CLIENT_B),
        { ...grant(), client: { id: CLIENT_A, name: PRIVATE, uri: "", logo_uri: "" } },
      ]),
      acknowledged(),
      acknowledged(),
      json([]),
    ];
    const result = await run();
    expect(result).toEqual({
      outcome: "revoked",
      scope: "current_user_active_grants",
      selected: 2,
      revoked: 2,
      remaining: 0,
      observation: "after_attempt",
      reason: null,
      access_tokens: "may_remain_valid_until_expiry",
      clients: [CLIENT_A, CLIENT_B].map((client_id) => ({
        client_id,
        receipt: "acknowledged",
        active_after: false,
      })),
    });
    expect(boundary.getClaims).toHaveBeenCalledWith(TOKEN_A);
    expect(boundary.createClient).toHaveBeenCalledWith(
      "https://synthetic.invalid",
      PUBLISHABLE_KEY,
      {
        global: { headers: { Authorization: `Bearer ${TOKEN_A}` } },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      },
    );
    expect(calls.map((call) => [call.method, call.url.toString()])).toEqual([
      ["GET", ENDPOINT],
      ["DELETE", `${ENDPOINT}?client_id=${CLIENT_A}`],
      ["DELETE", `${ENDPOINT}?client_id=${CLIENT_B}`],
      ["GET", ENDPOINT],
    ]);
    for (const call of calls) {
      expect(call.headers.get("authorization")).toBe(`Bearer ${TOKEN_A}`);
      expect(call.headers.get("apikey")).toBe(PUBLISHABLE_KEY);
      expect(call.redirect).toBe("error");
      expect(call.cache).toBe("no-store");
    }
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
    expect(boundary.adminAccess).not.toHaveBeenCalled();
    expect(boundary.setSession).not.toHaveBeenCalled();
    expect(boundary.listGrants).not.toHaveBeenCalled();
    expect(boundary.revokeGrant).not.toHaveBeenCalled();
  });

  it("binds user intent to the verified user before any provider request", async () => {
    expect(await run(USER_B, TOKEN_A)).toMatchObject({
      outcome: "not_applied",
      reason: "invalid_context",
      selected: null,
      revoked: 0,
    });
    expect(boundary.getClaims).toHaveBeenCalledWith(TOKEN_A);
    expect(providerFetch).not.toHaveBeenCalled();
  });
  it("requires the helper's user and verified subject to agree", async () => {
    expect(
      await revokeCurrentUserMcpGrants(
        { userId: USER_A, claims: { sub: USER_B } },
        { expectedUserId: USER_A },
      ),
    ).toMatchObject({ outcome: "not_applied", reason: "invalid_context" });
    expect(providerFetch).not.toHaveBeenCalled();
  });
  it.each([null, "invalid-signature"])(
    "lets the real middleware deny bearer %j before provider access",
    async (token) => {
      await expect(run(USER_A, token)).rejects.toMatchObject({ status: 401 });
      expect(providerFetch).not.toHaveBeenCalled();
    },
  );
  it.each([
    null,
    [],
    {},
    { expectedUserId: PRIVATE },
    { expectedUserId: USER_A, client_id: CLIENT_B },
    { expectedUserId: USER_A, userId: USER_B },
  ])("does not accept an actor/client substitution or malformed intent %j", (input) => {
    expect(() => parseMcpDisconnectInput(input)).toThrow(
      "Unable to verify the account for this disconnect request.",
    );
    expect(providerFetch).not.toHaveBeenCalled();
  });
  it.each([
    "http://synthetic.invalid",
    "https://user:password@synthetic.invalid",
    "https://synthetic.invalid/path",
    "https://synthetic.invalid?redirect=elsewhere",
    "https://synthetic.invalid#fragment",
    "not-a-url",
  ])(
    "does not send credentials to an invalid configured provider origin %s",
    async (configured) => {
      vi.stubEnv("SUPABASE_URL", configured);
      expect(await run()).toMatchObject({
        outcome: "not_applied",
        reason: "configuration_unavailable",
      });
      expect(providerFetch).not.toHaveBeenCalled();
    },
  );

  it("reports a verified empty selection as no operation, not an acknowledged revocation", async () => {
    replies = [json([])];
    expect(await run()).toMatchObject({
      outcome: "no_active_grants",
      selected: 0,
      revoked: 0,
      remaining: 0,
      observation: "initial",
      clients: [],
    });
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
  });
  it.each([
    null,
    {},
    "[]",
    { data: [] },
    [null],
    [{ client: { id: PRIVATE } }],
    [grant(), grant()],
    [grant(), { ...grant(), client: { id: CLIENT_A.toUpperCase() } }],
    [{ ...grant(), client: { id: CLIENT_A, name: null } }],
    [{ ...grant(), scopes: null }],
    [{ ...grant(), scopes: [7] }],
    [{ ...grant(), granted_at: "2026-02-30T00:00:00Z" }],
    [{ ...grant(), granted_at: "2026-11-25T24:00:00Z" }],
  ])(
    "does not mutate or fabricate an empty selection from malformed grant evidence %j",
    async (body) => {
      replies = [json(body)];
      expect(await run()).toMatchObject({
        outcome: "not_applied",
        selected: null,
        revoked: 0,
        remaining: null,
        reason: "grant_list_unavailable",
      });
      expect(calls.map((call) => call.method)).toEqual(["GET"]);
    },
  );
  it.each([201, 204, 206, 301, 401, 403, 404, 500])(
    "requires a complete 200 list, not HTTP %i",
    async (status) => {
      replies = [status === 204 ? acknowledged() : json([], status)];
      expect(await run()).toMatchObject({ outcome: "not_applied", selected: null });
      expect(calls.map((call) => call.method)).toEqual(["GET"]);
    },
  );
  it.each<{ headers: Record<string, string> }>([
    { headers: { "content-range": "0-0/2" } },
    { headers: { link: "<https://synthetic.invalid/next>; rel=next" } },
    { headers: { "content-type": "text/html" } },
    { headers: { "content-length": "65537" } },
  ])("rejects partial, unexpected, or oversized list headers %j", async ({ headers }) => {
    replies = [json([], 200, headers)];
    expect(await run()).toMatchObject({ outcome: "not_applied", selected: null });
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
  });
  it("bounds streamed response bytes even without Content-Length", async () => {
    replies = [json([{ ...grant(), unexpected: "x".repeat(65_536) }])];
    expect(await run()).toMatchObject({ outcome: "not_applied", selected: null });
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
  });
  it("does not accept malformed UTF-8 as a complete provider list", async () => {
    replies = [
      new Response(new Uint8Array([0xff, 0x5b, 0x5d]), {
        headers: { "content-type": "application/json" },
      }),
    ];
    expect(await run()).toMatchObject({ outcome: "not_applied", selected: null });
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
  });
  it("fails closed on more than 100 grants before deleting any", async () => {
    replies = [
      json(
        Array.from({ length: 101 }, (_, i) =>
          grant(`10000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`),
        ),
      ),
    ];
    expect(await run()).toMatchObject({ outcome: "not_applied", selected: null });
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
  });
  it("accepts the 100-grant boundary without silently truncating its receipt", async () => {
    const grants = Array.from({ length: 100 }, (_, i) =>
      grant(`10000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`),
    );
    replies = [json(grants), ...grants.map(() => acknowledged()), json([])];
    const result = await run();
    expect(result).toMatchObject({ outcome: "revoked", selected: 100, revoked: 100, remaining: 0 });
    expect(result.clients).toHaveLength(100);
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(100);
  });

  it.each([200, 202, 400, 401, 403, 404, 429, 500])(
    "does not turn DELETE HTTP %i into a 204 acknowledgement",
    async (status) => {
      replies = [json([grant()]), json({ message: PRIVATE }, status), json([])];
      expect(await run()).toMatchObject({
        outcome: "unverified",
        selected: 1,
        revoked: 0,
        remaining: 0,
        reason: "provider_not_acknowledged",
        clients: [
          {
            client_id: CLIENT_A,
            receipt: status === 404 ? "not_found" : "unverified",
            active_after: false,
          },
        ],
      });
    },
  );
  it("preserves partial acknowledgements and verified remaining grants", async () => {
    replies = [
      json([grant(), grant(CLIENT_B)]),
      acknowledged(),
      json({ message: PRIVATE }, 500),
      json([grant(CLIENT_B)]),
    ];
    expect(await run()).toMatchObject({
      outcome: "incomplete",
      selected: 2,
      revoked: 1,
      remaining: 1,
      reason: "grants_remaining",
      clients: [
        { client_id: CLIENT_A, receipt: "acknowledged", active_after: false },
        { client_id: CLIENT_B, receipt: "unverified", active_after: true },
      ],
    });
  });
  it("reports a new concurrent grant without adding it to the original mutation selection", async () => {
    replies = [json([grant()]), acknowledged(), json([grant(CLIENT_C)])];
    expect(await run()).toMatchObject({
      outcome: "incomplete",
      revoked: 1,
      remaining: 1,
      clients: [{ client_id: CLIENT_A, active_after: false }],
    });
    expect(
      calls
        .filter((call) => call.method === "DELETE")
        .map((call) => call.url.searchParams.get("client_id")),
    ).toEqual([CLIENT_A]);
  });
  it("does not certify disconnect when an acknowledged client's grant is active again", async () => {
    replies = [json([grant()]), acknowledged(), json([grant()])];
    expect(await run()).toMatchObject({
      outcome: "incomplete",
      revoked: 1,
      remaining: 1,
      clients: [{ receipt: "acknowledged", active_after: true }],
    });
  });
  it("treats a lost response after a possible commit as unverified even when readback is empty", async () => {
    replies = [json([grant()]), new Error(PRIVATE), json([])];
    expect(await run()).toMatchObject({
      outcome: "unverified",
      revoked: 0,
      remaining: 0,
      clients: [{ receipt: "unverified", active_after: false }],
    });
  });
  it.each(["rejected", "null", "partial", "malformed"])(
    "retains a real acknowledgement when readback is %s",
    async (kind) => {
      const readback =
        kind === "rejected"
          ? new Error(PRIVATE)
          : kind === "null"
            ? json(null)
            : kind === "partial"
              ? json([], 206)
              : new Response(PRIVATE, { headers: { "content-type": "application/json" } });
      replies = [json([grant()]), acknowledged(), readback];
      expect(await run()).toMatchObject({
        outcome: "unverified",
        selected: 1,
        revoked: 1,
        remaining: null,
        observation: "unavailable",
        reason: "readback_unavailable",
        clients: [{ receipt: "acknowledged", active_after: null }],
      });
    },
  );
  it("a later empty selection is a harmless no-op and does not invent a second revocation", async () => {
    expect(await run()).toMatchObject({ outcome: "revoked", revoked: 1 });
    replies = [json([])];
    expect(await run()).toMatchObject({ outcome: "no_active_grants", revoked: 0 });
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });
  it("does not leak raw provider errors in receipts or console logs", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    replies = [json([grant()]), new Error(PRIVATE), new Error(PRIVATE)];
    const result = await run();
    expect(
      JSON.stringify({ result, errors: error.mock.calls, warnings: warn.mock.calls }),
    ).not.toContain(PRIVATE);
    expect(result).toMatchObject({ outcome: "unverified", revoked: 0, remaining: null });
  });

  it("bounds a stalled initial list before any mutation", async () => {
    vi.useFakeTimers();
    providerFetch.mockImplementation(async (input, init) => {
      recordCall(input, init);
      return failOnAbort(init?.signal);
    });
    const result = run();
    await vi.advanceTimersByTimeAsync(4_001);
    expect(await result).toMatchObject({
      outcome: "not_applied",
      reason: "grant_list_unavailable",
    });
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
  });
  it("stops launching deletes after the budget, retains uncertainty, and still attempts bounded readback", async () => {
    vi.useFakeTimers();
    const grants = Array.from({ length: 5 }, (_, i) =>
      grant(`10000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`),
    );
    providerFetch.mockImplementation(async (input, init) => {
      const call = recordCall(input, init);
      return call.method === "GET" ? json(grants) : failOnAbort(init?.signal);
    });
    const result = run();
    await vi.advanceTimersByTimeAsync(15_001);
    const receipt = await result;
    expect(receipt).toMatchObject({ outcome: "incomplete", selected: 5, revoked: 0, remaining: 5 });
    expect(receipt.clients.map((client) => client.receipt)).toEqual([
      "unverified",
      "unverified",
      "unverified",
      "unverified",
      "not_attempted",
    ]);
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(4);
    expect(calls.at(-1)?.method).toBe("GET");
  });
  it("keeps two concurrent actors' verified bearer, selection, and readback private", async () => {
    const reads = new Map<string, number>();
    const held: Array<() => void> = [];
    providerFetch.mockImplementation(async (input, init) => {
      const call = recordCall(input, init);
      const token = call.headers.get("authorization") ?? "";
      const client = token === `Bearer ${TOKEN_A}` ? CLIENT_A : CLIENT_B;
      if (call.method === "GET") {
        const count = reads.get(token) ?? 0;
        reads.set(token, count + 1);
        return json(count === 0 ? [grant(client)] : []);
      }
      expect(call.url.searchParams.get("client_id")).toBe(client);
      await new Promise<void>((resolve) => {
        held.push(resolve);
        if (held.length === 2) held.forEach((release) => release());
      });
      return acknowledged();
    });
    const [a, b] = await Promise.all([run(USER_A, TOKEN_A), run(USER_B, TOKEN_B)]);
    expect(a).toMatchObject({ outcome: "revoked", clients: [{ client_id: CLIENT_A }] });
    expect(b).toMatchObject({ outcome: "revoked", clients: [{ client_id: CLIENT_B }] });
    expect(reads).toEqual(
      new Map([
        [`Bearer ${TOKEN_A}`, 2],
        [`Bearer ${TOKEN_B}`, 2],
      ]),
    );
  });
});
