import { createHmac } from "node:crypto";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wrapTool } from "@/lib/mcp/_telemetry";

const auditState = vi.hoisted(() => ({ rows: [] as Array<{ table: string; row: Record<string, unknown> }> }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn((table: string) => ({
      insert: vi.fn((row: Record<string, unknown>) => {
        auditState.rows.push({ table, row });
        return Promise.resolve({ data: null, error: null });
      }),
    })),
  })),
}));

function context(userId: string): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => "opaque-session-token",
  } as unknown as ToolContext;
}

/** m6: args_hash is an HMAC-SHA256 under the server key, not a plain SHA-256 that can be guessed. */
function hashCanonicalArgs(args: Record<string, unknown>): string {
  const canonical = Object.fromEntries(Object.entries(args).sort(([left], [right]) => left.localeCompare(right)));
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(JSON.stringify(canonical)).digest("hex");
}

describe("T050 MCP telemetry reason and args hash", () => {
  beforeEach(() => {
    auditState.rows.length = 0;
    vi.stubEnv("SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("writes one allowed-call audit row with a canonical args hash and no raw arguments", async () => {
    const args = {
      target_user_id: "target-user-private-id",
      reason: "Review this account report",
      contact_email: "private@example.test",
      access_token: "opaque-input-secret",
    };
    const tool = {
      name: "mcp_t050_allowed",
      handler: vi.fn(async (_args: unknown, _context: ToolContext) => ({
        content: [{ type: "text" as const, text: "allowed" }],
      })),
    };

    const wrapped = wrapTool(tool as never) as typeof tool;
    await wrapped.handler(args, context("admin-user-id"));

    expect(auditState.rows).toHaveLength(1);
    expect(auditState.rows[0].table).toBe("mcp_tool_calls");
    expect(auditState.rows[0].row).toMatchObject({
      user_id: "admin-user-id",
      tool: "mcp_t050_allowed",
      ok: true,
      reason: args.reason,
      args_hash: hashCanonicalArgs(args),
    });
    const serializedRow = JSON.stringify(auditState.rows[0].row);
    expect(serializedRow).not.toContain(args.target_user_id);
    expect(serializedRow).not.toContain(args.contact_email);
    expect(serializedRow).not.toContain(args.access_token);
    expect(auditState.rows[0].row).not.toHaveProperty("args");
  });

  it("writes one refused-player audit row with the attempted reason and input fingerprint", async () => {
    const args = { reason: "Investigate this staff-only report", target_id: "private-target-id" };
    const tool = {
      name: "mcp_t050_refused",
      handler: vi.fn(async (_args: unknown, _context: ToolContext) => ({
        content: [{ type: "text" as const, text: "[not_permitted] Account is not allowed." }],
        structuredContent: { error: { code: "not_permitted", message: "Account is not allowed." } },
        isError: true,
      })),
    };

    const wrapped = wrapTool(tool as never) as typeof tool;
    const result = await wrapped.handler(args, context("player-user-id"));

    expect(result.isError).toBe(true);
    expect(auditState.rows).toHaveLength(1);
    expect(auditState.rows[0].row).toMatchObject({
      user_id: "player-user-id",
      tool: "mcp_t050_refused",
      ok: false,
      error_code: "not_permitted",
      reason: args.reason,
      args_hash: hashCanonicalArgs(args),
    });
    expect(JSON.stringify(auditState.rows[0].row)).not.toContain(args.target_id);
  });
});
