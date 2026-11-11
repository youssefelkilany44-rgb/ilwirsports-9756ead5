import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wrapTool } from "@/lib/mcp/_telemetry";
import adminErrorsTool from "@/lib/mcp/tools/admin-errors";

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  getErrorOccurrences: vi.fn(),
  occurrenceQueries: [] as Array<{ column: string; key: string; limit: number }>,
  occurrenceReadError: false,
  listAdminRpcErrors: vi.fn(),
  listSwErrors: vi.fn(),
  requestToken: "admin-errors-session-token",
  rows: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(() =>
    new Request("https://ilwirsports.test/mcp", {
      headers: { authorization: `Bearer ${state.requestToken}` },
    }),
  ),
}));

vi.mock("@/lib/admin-truth.functions", () => ({ getErrorOccurrences: state.getErrorOccurrences }));
vi.mock("@/lib/admin/rpc-errors.functions", () => ({ listAdminRpcErrors: state.listAdminRpcErrors }));
vi.mock("@/lib/admin/sw-errors.functions", () => ({ listSwErrors: state.listSwErrors }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: state.requireAdmin,
  supabaseServiceRole: state.supabaseServiceRole,
  guardError: (guard: { code: string; error: string }) => ({
    content: [{ type: "text", text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  }),
  errorResult: (message: string, code = "tool_error") => ({
    content: [{ type: "text", text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  }),
  jsonResult: (payload: unknown) => ({
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
  }),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn((table: string) => ({
      insert: vi.fn((row: Record<string, unknown>) => {
        state.auditRows.push({ table, row });
        return Promise.resolve({ data: null, error: null });
      }),
      select: vi.fn(() => ({
        order: vi.fn(() => ({
          limit: vi.fn(() => Promise.resolve({ data: state.rows, count: state.rows.length, error: null })),
        })),
      })),
    })),
  })),
}));

function context(userId: string, token = "admin-errors-session-token"): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => token,
  } as unknown as ToolContext;
}

describe("T053 MCP admin_errors", () => {
  beforeEach(() => {
    state.requireAdmin.mockReset().mockResolvedValue({ ok: true, userId: "admin-user-id" });
    state.getErrorOccurrences.mockReset().mockResolvedValue({
      total: 1,
      rows: [
        {
          id: "occurrence-id",
          who: { kind: "user", label: "Member member@example.test" },
          route: "/store",
          source: "realtimenotifications",
          message: "Realtime subscription TIMED_OUT member@example.test +60123456789",
          user_agent_summary: "Chrome",
          context: { access_token: "raw-secret" },
          occurred_at: "2026-10-22T12:00:00.000Z",
        },
      ],
    });
    state.listAdminRpcErrors.mockReset().mockResolvedValue([
      {
        id: "rpc-row-id",
        created_at: "2026-10-22T11:00:00.000Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 2,
        message: "RPC failed for member@example.test +60123456789",
        stack: "Error: raw stack line",
        context: { access_token: "raw-secret" },
      },
    ]);
    state.listSwErrors.mockReset().mockResolvedValue([
      {
        id: "sw-row-id",
        created_at: "2026-10-22T10:00:00.000Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 3,
        message: "Worker failed for member@example.test +60123456789",
        stack: "Error: raw stack line",
        route: "/",
        user_agent: "Private user agent",
        context: { access_token: "raw-secret", kind: "prayer", action: "prayer.diary.read" },
      },
    ]);
    state.rows = [
      {
        id: "client-row-id",
        source: "realtimenotifications",
        message: "Realtime subscription TIMED_OUT",
        route: "/store",
        created_at: "2026-10-19T14:21:32.624Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 169,
        dedupe_key: "realtimenotifications::Realtime subscription TIMED_OUT::private",
        stack: "Error: do-not-return-stack",
        user_id: "private-user-id",
        session_id: "private-session-id",
        context: { access_token: "raw-secret" },
      },
      {
        id: "admin-row-id",
        source: "admin-rpc",
        message: "RPC failed for member@example.test +60123456789",
        route: "/admin/users",
        created_at: "2026-10-22T11:00:00.000Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 1,
        dedupe_key: "admin-rpc::private message and stack",
        stack: "Error: do-not-return-stack",
        user_id: "private-user-id",
        session_id: "private-session-id",
        context: { access_token: "raw-secret" },
      },
      {
        id: "private-row-id",
        source: "client",
        message: 'bank_account=1234567890123456 profile_name="Member Example" prayer_text="quiet prayer phrase"',
        route: "/profile/member@example.test/123456789",
        created_at: "2026-10-22T11:00:00.000Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 1,
        dedupe_key: "private::sensitive",
        user_id: "private-user-id",
        context: { access_token: "raw-secret" },
      },
      {
        id: "name-only-row-id",
        source: "client",
        message: "Member Example failed to save.",
        route: "/profile",
        created_at: "2026-10-22T11:00:00.000Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 1,
        dedupe_key: "private::name-only",
        user_id: "private-user-id",
      },
      {
        id: "untrusted-fields-row-id",
        source: "john-doe",
        message: "AUTH_MEMBER_EXAMPLE_FAILED",
        route: "/custom/Member Example",
        created_at: "2026-10-22T11:00:00.000Z",
        last_seen_at: "2026-10-22T12:00:00.000Z",
        occurrences: 1,
        dedupe_key: "private::untrusted-fields",
        user_id: "private-user-id",
      },
    ];
    state.auditRows.length = 0;
    state.occurrenceQueries.length = 0;
    state.occurrenceReadError = false;
    state.requestToken = "admin-errors-session-token";
    state.supabaseServiceRole.mockReturnValue({ from: vi.fn((table: string) => {
      if (table === "client_error_occurrences") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((column: string, key: string) => ({
              order: vi.fn(() => ({
                limit: vi.fn((limit: number) => {
                  state.occurrenceQueries.push({ column, key, limit });
                  return Promise.resolve(state.occurrenceReadError
                    ? { data: null, count: null, error: { message: "private database details" } }
                    : {
                      data: [
                        {
                          user_id: "private-user-id",
                          route: "/store",
                          source: "realtimenotifications",
                          message: "Realtime subscription TIMED_OUT member@example.test +60123456789",
                          occurred_at: "2026-10-22T12:00:00.000Z",
                        },
                      ],
                      count: 1,
                      error: null,
                    });
                }),
              })),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(() => Promise.resolve({ data: state.rows, count: state.rows.length, error: null })),
          })),
        })),
      };
    }) });
    vi.stubEnv("SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("requires a meaningful reason", () => {
    expect(adminErrorsTool.inputSchema!.reason.safeParse("short").success).toBe(false);
    expect(adminErrorsTool.inputSchema!.reason.safeParse("Investigate current error groups").success).toBe(true);
  });

  it.each([
    {
      name: "withholds a client-controlled suffix on a recognized error code",
      source: "router.defaultErrorComponent",
      route: "/store",
      message: "AUTH_MEMBER_EXAMPLE_FAILED",
      field: "message" as const,
      expected: "Error code family: AUTH.",
      untrusted: "MEMBER_EXAMPLE",
    },
    {
      name: "maps an unrecognized source instead of echoing a name",
      source: "john-doe",
      route: "/store",
      message: "Request failed.",
      field: "source" as const,
      expected: "other",
      untrusted: "john-doe",
    },
    {
      name: "maps a custom route root and segments to a generic route",
      source: "router.defaultErrorComponent",
      route: "/custom/Member Example",
      message: "Request failed.",
      field: "route" as const,
      expected: "/[other]",
      untrusted: "Member Example",
    },
  ])("$name", async ({ source, route, message, field, expected, untrusted }) => {
    state.rows = [{ source, route, message, occurrences: 1 }];
    const wrapped = wrapTool(adminErrorsTool as never) as typeof adminErrorsTool;
    const result = await wrapped.handler(
      { reason: "Investigate current error groups", limit: 1, group_id: undefined, occurrence_limit: 20 },
      context("admin-user-id"),
    );
    const group = (result.structuredContent as any).client_error_groups[0];

    expect(group[field]).toBe(expected);
    expect(JSON.stringify(group)).not.toContain(untrusted);
  });

  it("groups all-route errors, projects SW/RPC and occurrence details safely, scopes the old baseline, and audits once", async () => {
    const input = { reason: "Investigate current error groups", limit: 50, group_id: undefined, occurrence_limit: 20 };
    const wrapped = wrapTool(adminErrorsTool as never) as typeof adminErrorsTool;
    const result = await wrapped.handler(input, context("admin-user-id"));
    const payload = result.structuredContent as any;

    expect(state.requireAdmin).toHaveBeenCalledTimes(1);
    expect(state.listSwErrors).toHaveBeenCalledWith({ data: { limit: 50 } });
    expect(state.listAdminRpcErrors).toHaveBeenCalledWith({ data: { limit: 50 } });
    expect(payload.client_error_groups.map((group: any) => group.route)).toEqual(
      expect.arrayContaining(["/store", "/admin/users", "/profile/:id/:id", "/profile", "/[other]"]),
    );
    expect(payload.sw_errors).toHaveLength(1);
    expect(payload.rpc_errors).toHaveLength(1);
    expect(payload.baseline_diff).toMatchObject({
      source: "specs/021-trust-admin-mcp-closure/evidence/phase-d/errors-baseline.json",
      scope: "store_only",
      complete: false,
      new_group_count: null,
    });
    expect(JSON.stringify(payload)).not.toMatch(/member@example\.test|60123456789|raw-secret|private-user-id|private-session-id|do-not-return-stack|Private user agent|1234567890123456|Member Example|quiet prayer phrase|prayer|john-doe|AUTH_MEMBER_EXAMPLE_FAILED|dedupe_key/);
    expect(payload.client_error_groups.find((group: any) => group.route === "/profile").message).toBe("Operation failed.");
    expect(payload.client_error_groups).toContainEqual(
      expect.objectContaining({ source: "other", route: "/[other]", message: "Error code family: AUTH." }),
    );

    const storeGroup = payload.client_error_groups.find((group: any) => group.route === "/store");
    const occurrenceInput = { reason: "Inspect the selected store error", group_id: storeGroup.group_id, limit: 20 };
    const withOccurrences = await wrapped.handler(occurrenceInput as never, context("admin-user-id"));
    const occurrencePayload = withOccurrences.structuredContent as any;
    expect(state.getErrorOccurrences).not.toHaveBeenCalled();
    expect(state.occurrenceQueries).toContainEqual({
      column: "dedupe_key",
      key: state.rows[0].dedupe_key,
      limit: 20,
    });
    expect(occurrencePayload.occurrences.rows).toHaveLength(1);
    expect(occurrencePayload.occurrences.rows[0]).toMatchObject({
      actor_kind: "user",
      route: "/store",
      message: "Realtime subscription timed out.",
    });
    expect(JSON.stringify(occurrencePayload)).not.toMatch(/member@example\.test|60123456789|raw-secret|private-user-id/);

    expect(state.auditRows).toHaveLength(2);
    expect(state.auditRows[0].table).toBe("mcp_tool_calls");
    expect(state.auditRows[0].row).toMatchObject({
      user_id: "admin-user-id",
      tool: "admin_errors",
      ok: true,
      reason: input.reason,
    });
    expect(state.auditRows[0].row.args_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(state.auditRows[0].row).not.toHaveProperty("args");
  });

  it("fails closed when the service-role occurrence read is unavailable without leaking SQL or PII", async () => {
    const wrapped = wrapTool(adminErrorsTool as never) as typeof adminErrorsTool;
    const overview = await wrapped.handler(
      { reason: "Investigate group detail errors", limit: 20, group_id: undefined, occurrence_limit: 10 },
      context("admin-user-id"),
    );
    const group = (overview.structuredContent as any).client_error_groups
      .find((row: any) => row.route === "/store");
    state.occurrenceReadError = true;
    const failed = await wrapped.handler(
      { reason: "Investigate group detail errors", limit: 20, group_id: group.group_id, occurrence_limit: 10 },
      context("admin-user-id"),
    );
    expect(failed.isError).toBe(true);
    expect((failed.structuredContent as any).error.code).toBe("error_report_read_failed");
    expect(JSON.stringify(failed)).not.toMatch(/private database details|member@example\.test|private-user-id|raw-secret/);
    expect(state.occurrenceQueries).toContainEqual({
      column: "dedupe_key",
      key: state.rows[0].dedupe_key,
      limit: 10,
    });
  });

  it("refuses request-context mismatch and non-admin callers before reading errors", async () => {
    const wrapped = wrapTool(adminErrorsTool as never) as typeof adminErrorsTool;
    state.requestToken = "different-request-token";
    const mismatch = await wrapped.handler(
      { reason: "Investigate current error groups", limit: 50, group_id: undefined, occurrence_limit: 20 },
      context("admin-user-id"),
    );
    expect(mismatch.isError).toBe(true);
    expect((mismatch.structuredContent as any).error.code).toBe("auth_context_mismatch");
    expect(state.requireAdmin).not.toHaveBeenCalled();

    state.requestToken = "admin-errors-session-token";
    state.requireAdmin.mockResolvedValue({ ok: false, code: "forbidden", error: "Admin access required" });
    const player = await wrapped.handler(
      { reason: "Investigate current error groups", limit: 50, group_id: undefined, occurrence_limit: 20 },
      context("player-user-id"),
    );
    expect(player.isError).toBe(true);
    expect((player.structuredContent as any).error.code).toBe("forbidden");
    expect(state.supabaseServiceRole).not.toHaveBeenCalled();
    expect(state.listSwErrors).not.toHaveBeenCalled();
    expect(state.listAdminRpcErrors).not.toHaveBeenCalled();
    expect(state.getErrorOccurrences).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(2);
    expect(state.auditRows.every(({ table }) => table === "mcp_tool_calls")).toBe(true);
  });
});
