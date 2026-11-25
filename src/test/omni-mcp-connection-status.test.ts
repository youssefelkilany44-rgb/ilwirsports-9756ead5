// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMyAssistantStatus, type AssistantStatus } from "@/lib/mcp-connection.functions";
import { getMcpConnectionStatus, type McpConnectionStatus } from "@/lib/mcp-connect.functions";

type Receipt = { data?: unknown; error?: unknown; count?: unknown };
type Call = {
  schema: string;
  table: string;
  columns?: string;
  filters: Array<[string, string, unknown]>;
};
interface Query extends PromiseLike<Receipt> {
  select(columns: string, options?: unknown): Query;
  eq(column: string, value: unknown): Query;
  is(column: string, value: unknown): Query;
  gte(column: string, value: unknown): Query;
  order(column: string, options: unknown): Query;
  limit(count: number): Query;
  maybeSingle(): Promise<Receipt>;
}
interface ServerFunctionChain {
  inputValidator(parser: unknown): ServerFunctionChain;
  middleware(steps: unknown[]): ServerFunctionChain;
  handler<T>(handler: T): T;
}
const db = vi.hoisted(() => ({ from: vi.fn(), schema: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: ServerFunctionChain = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: <T>(handler: T) => handler,
    };
    return chain;
  },
}));

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const TIME = "2026-11-25T00:00:00.123456+00:00";
const PRIVATE = "private database detail: Bearer PRIVATE_TOKEN";
const UNAVAILABLE = "MCP connection status is unavailable. Try checking again later.";
const UNKNOWN: AssistantStatus = {
  connected: false,
  lastUsedAt: null,
  lastOkAt: null,
  lastErrorCode: null,
  calls30d: 0,
  unknown: true,
};
const args = { context: { userId: USER } };
const assistant = getMyAssistantStatus as unknown as (
  input: typeof args,
) => Promise<AssistantStatus>;
const consents = getMcpConnectionStatus as unknown as (
  input: typeof args,
) => Promise<McpConnectionStatus>;
let replies: Array<Receipt | Error>;
let calls: Call[];

function from(schema: string, table: string): Query {
  const response = replies.shift();
  if (!response) throw new Error("Unexpected query");
  const call: Call = { schema, table, filters: [] };
  calls.push(call);
  const finish = () =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
  const query: Query = {
    select: (columns, _options) => {
      call.columns = columns;
      return query;
    },
    eq: (column, value) => {
      call.filters.push(["eq", column, value]);
      return query;
    },
    is: (column, value) => {
      call.filters.push(["is", column, value]);
      return query;
    },
    gte: (column, value) => {
      call.filters.push(["gte", column, value]);
      return query;
    },
    order: () => query,
    limit: () => query,
    maybeSingle: finish,
    then: (resolve, reject) => finish().then(resolve, reject),
  };
  return query;
}
function assistantReplies(): Receipt[] {
  return [
    {
      data: { created_at: TIME, ok: false, error_code: "not_found", private_detail: PRIVATE },
      error: null,
    },
    { data: { created_at: TIME, private_detail: PRIVATE }, error: null },
    { data: null, count: 3, error: null },
  ];
}
function consentReplies(): Receipt[] {
  return [
    {
      data: [
        {
          client_id: "synthetic-client",
          granted_at: TIME,
          revoked_at: null,
          private_detail: PRIVATE,
        },
      ],
      error: null,
    },
    { data: [{ created_at: TIME, private_detail: PRIVATE }], error: null },
  ];
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-status-test-key");
  replies = assistantReplies();
  calls = [];
  db.from.mockImplementation((table: string) => from("public", table));
  db.schema.mockImplementation((schema: string) => ({
    from: (table: string) => from(schema, table),
  }));
});
afterEach(() => vi.unstubAllEnvs());

describe("observed assistant activity status", () => {
  it("returns only scoped counts and timestamps from complete successful evidence", async () => {
    expect(await assistant(args)).toEqual({
      connected: true,
      lastUsedAt: TIME,
      lastOkAt: TIME,
      lastErrorCode: "not_found",
      calls30d: 3,
      unknown: false,
    });
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(call.table).toBe("mcp_tool_calls");
      expect(call.filters).toContainEqual(["eq", "user_id", USER]);
    }
  });
  it("reports no history only on successful empty reads and a real zero count", async () => {
    replies = [
      { data: null, error: null },
      { data: null, error: null },
      { data: null, count: 0, error: null },
    ];
    expect(await assistant(args)).toEqual({ ...UNKNOWN, unknown: false });
  });
  it.each([0, 1, 2])("reports unknown when resolved query %i contains an error", async (index) => {
    const configured = assistantReplies();
    configured[index] = { ...configured[index], error: { message: PRIVATE } };
    replies = configured;
    expect(await assistant(args)).toEqual(UNKNOWN);
  });
  it.each([undefined, false, ""])(
    "rejects a malformed success envelope error=%j",
    async (error) => {
      replies = [{ ...assistantReplies()[0], error }, ...assistantReplies().slice(1)];
      expect(await assistant(args)).toEqual(UNKNOWN);
    },
  );
  it.each([undefined, null, -1, 0.5, Number.NaN])(
    "does not invent a count for %j",
    async (count) => {
      replies[2] = { data: null, count, error: null };
      expect(await assistant(args)).toEqual(UNKNOWN);
    },
  );
  it.each([
    undefined,
    { created_at: "not-a-date", ok: true, error_code: null },
    { created_at: TIME, ok: "true", error_code: null },
    { created_at: TIME, ok: false, error_code: PRIVATE },
  ])("does not certify malformed activity data %j", async (data) => {
    replies[0] = { data, error: null };
    expect(await assistant(args)).toEqual(UNKNOWN);
  });
  it("handles rejected reads without exposing the backend exception", async () => {
    replies[1] = new Error(PRIVATE);
    expect(await assistant(args)).toEqual(UNKNOWN);
  });
  it("does not access the service client when its configuration is absent", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await assistant(args)).toEqual(UNKNOWN);
    expect(db.from).not.toHaveBeenCalled();
  });
});

describe("own OAuth consent/activity status", () => {
  beforeEach(() => {
    replies = consentReplies();
  });
  it("projects successful consent evidence without changing its public success shape", async () => {
    expect(await consents(args)).toEqual({
      connected: true,
      consents: 1,
      lastToolCallAt: TIME,
      activeClients: [{ client_id: "synthetic-client", granted_at: TIME }],
    });
    expect(calls.map((call) => [call.schema, call.table])).toEqual([
      ["auth", "oauth_consents"],
      ["public", "mcp_tool_calls"],
    ]);
    for (const call of calls) expect(call.filters).toContainEqual(["eq", "user_id", USER]);
    expect(calls[0].filters).toContainEqual(["is", "revoked_at", null]);
  });
  it("accepts verified empty arrays as no active consent evidence", async () => {
    replies = [
      { data: [], error: null },
      { data: [], error: null },
    ];
    expect(await consents(args)).toEqual({
      connected: false,
      consents: 0,
      lastToolCallAt: null,
      activeClients: [],
    });
  });
  it.each([0, 1])(
    "rejects unavailable query %i instead of reporting disconnected",
    async (index) => {
      const configured = consentReplies();
      configured[index] = { ...configured[index], error: { message: PRIVATE } };
      replies = configured;
      await expect(consents(args)).rejects.toThrow(UNAVAILABLE);
    },
  );
  it.each([undefined, false, ""])("rejects malformed consent envelopes error=%j", async (error) => {
    replies[0] = { ...consentReplies()[0], error };
    await expect(consents(args)).rejects.toThrow(UNAVAILABLE);
  });
  it.each([
    null,
    undefined,
    [{ client_id: "", granted_at: null, revoked_at: null }],
    [{ client_id: "client", granted_at: null, revoked_at: TIME }],
  ])("rejects missing or malformed consent evidence %j", async (data) => {
    replies[0] = { data, error: null };
    await expect(consents(args)).rejects.toThrow(UNAVAILABLE);
  });
  it("maps rejected queries to the same constant safe error", async () => {
    replies[0] = new Error(PRIVATE);
    await expect(consents(args)).rejects.toThrow(UNAVAILABLE);
  });
  it("does not query when service configuration is unavailable", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    await expect(consents(args)).rejects.toThrow(UNAVAILABLE);
    expect(db.schema).not.toHaveBeenCalled();
  });
});
