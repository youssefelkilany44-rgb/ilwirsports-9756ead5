import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminFeatureFlagsTool from "@/lib/mcp/tools/admin-feature-flags";

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  setFeatureFlags: vi.fn(),
  flagRows: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
}));

vi.mock("@/lib/feature-flags.functions", () => ({
  setFeatureFlags: state.setFeatureFlags,
}));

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

function ctx(userId = "admin-user-1"): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => "token-admin",
  } as unknown as ToolContext;
}

const invokeFeatureFlagsTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminFeatureFlagsTool.handler as any)(input, context);

describe("T063 MCP admin_feature_flags", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];
    state.flagRows = [
      {
        key: "tournaments",
        enabled: true,
        status: "coming_soon",
        title: "Tournaments",
        message: null,
      },
      {
        key: "ai_calls",
        enabled: false,
        status: "coming_soon",
        title: "AI Confirm Calls",
        message: "Coming soon",
      },
    ];

    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        select: () => ({
          order: () => Promise.resolve({ data: state.flagRows, error: null }),
        }),
        insert: (row: Record<string, unknown>) => {
          state.auditRows.push({ table, row });
          return Promise.resolve({ data: null, error: null });
        },
      }),
    }));

    state.setFeatureFlags.mockReset().mockResolvedValue({
      ok: true,
      updated: 1,
      keys: ["tournaments"],
    });
  });

  it("refuses a non-admin player before reading or setting feature flags", async () => {
    state.requireAdmin.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const res = await invokeFeatureFlagsTool(
      {
        action: "set",
        key: "tournaments",
        enabled: false,
        reason: "Player trying to disable tournaments",
      },
      ctx("player-user-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("lists current feature flags for an admin", async () => {
    const res = await invokeFeatureFlagsTool(
      {
        action: "list",
        reason: "Audit current production feature flags",
      },
      ctx(),
    );

    expect(res.isError).toBeFalsy();
    const body = res.structuredContent as any;
    expect(body.ok).toBe(true);
    expect(body.count).toBe(2);
    expect(body.flags[0].key).toBe("tournaments");
  });

  it("requires preview -> confirm_token before calling setFeatureFlags and writes an audit row", async () => {
    const previewRes = await invokeFeatureFlagsTool(
      {
        action: "set",
        key: "tournaments",
        enabled: true,
        status: "coming_soon",
        reason: "Unlock tournaments flag after QA verification",
      },
      ctx(),
    );

    expect(previewRes.isError).toBeFalsy();
    const previewBody = previewRes.structuredContent as any;
    expect(previewBody.mode).toBe("preview");
    expect(previewBody.confirm_token).toEqual(expect.any(String));
    expect(state.setFeatureFlags).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);

    const confirmRes = await invokeFeatureFlagsTool(
      {
        action: "set",
        key: "tournaments",
        enabled: true,
        status: "coming_soon",
        reason: "Unlock tournaments flag after QA verification",
        confirm_token: previewBody.confirm_token,
      },
      ctx(),
    );

    expect(confirmRes.isError).toBeFalsy();
    const confirmBody = confirmRes.structuredContent as any;
    expect(confirmBody.ok).toBe(true);
    expect(confirmBody.mode).toBe("confirmed");
    expect(state.setFeatureFlags).toHaveBeenCalledWith({
      data: {
        flags: [{ key: "tournaments", enabled: true, status: "coming_soon" }],
      },
    });
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]?.table).toBe("store_audit_log");
    expect(state.auditRows[0]?.row).toMatchObject({
      actor: "admin-user-1",
      action: "feature_flags.set",
    });
  });
});
