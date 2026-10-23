import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminSecurityFindingsTool from "@/lib/mcp/tools/admin-security-findings";

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  listSecurityFindings: vi.fn(),
  updateSecurityFinding: vi.fn(),
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
}));

vi.mock("@/lib/admin-security-findings.functions", () => ({
  listSecurityFindings: state.listSecurityFindings,
  updateSecurityFinding: state.updateSecurityFinding,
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

const invokeSecurityFindingsTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminSecurityFindingsTool.handler as any)(input, context);

const FINDING_ID = "77777777-7777-4777-8777-777777777777";

describe("T066 MCP admin_security_findings", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];

    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        insert: (row: Record<string, unknown>) => {
          state.auditRows.push({ table, row });
          return Promise.resolve({ data: null, error: null });
        },
      }),
    }));

    state.listSecurityFindings.mockReset().mockResolvedValue({
      findings: [
        {
          id: FINDING_ID,
          code: "RLS_PARTICIPANTS_GRANTS",
          title: "Restrict session_participants grants",
          severity: "warn",
          status: "open",
          category: "rls",
          notes: null,
        },
      ],
    });

    state.updateSecurityFinding.mockReset().mockResolvedValue({
      finding: {
        id: FINDING_ID,
        status: "fixed_in_app",
        notes: "Closed by migration 20261022095000",
      },
    });
  });

  it("refuses a non-admin player before listing or updating security findings", async () => {
    state.requireAdmin.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const res = await invokeSecurityFindingsTool(
      {
        action: "list",
        reason: "Player trying to read security findings",
      },
      ctx("player-user-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.listSecurityFindings).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("lists security findings for an admin with optional status/severity filtering", async () => {
    const res = await invokeSecurityFindingsTool(
      {
        action: "list",
        status: "open",
        reason: "Review open security findings before launch gate",
      },
      ctx(),
    );

    expect(res.isError).toBeFalsy();
    const body = res.structuredContent as any;
    expect(body.ok).toBe(true);
    expect(body.count).toBe(1);
    expect(body.findings[0].id).toBe(FINDING_ID);
  });

  it("requires preview -> confirm_token before updating a security finding and writes an audit row", async () => {
    const previewRes = await invokeSecurityFindingsTool(
      {
        action: "update",
        id: FINDING_ID,
        status: "fixed_in_app",
        notes: "Closed by migration 20261022095000",
        reason: "Mark participant grant finding fixed after migration",
      },
      ctx(),
    );

    expect(previewRes.isError).toBeFalsy();
    const previewBody = previewRes.structuredContent as any;
    expect(previewBody.mode).toBe("preview");
    expect(previewBody.confirm_token).toEqual(expect.any(String));
    expect(state.updateSecurityFinding).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);

    const confirmRes = await invokeSecurityFindingsTool(
      {
        action: "update",
        id: FINDING_ID,
        status: "fixed_in_app",
        notes: "Closed by migration 20261022095000",
        reason: "Mark participant grant finding fixed after migration",
        confirm_token: previewBody.confirm_token,
      },
      ctx(),
    );

    expect(confirmRes.isError).toBeFalsy();
    const confirmBody = confirmRes.structuredContent as any;
    expect(confirmBody.ok).toBe(true);
    expect(confirmBody.mode).toBe("confirmed");
    expect(state.updateSecurityFinding).toHaveBeenCalledWith({
      data: {
        id: FINDING_ID,
        status: "fixed_in_app",
        notes: "Closed by migration 20261022095000",
      },
    });
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]?.table).toBe("store_audit_log");
    expect(state.auditRows[0]?.row).toMatchObject({
      actor: "admin-user-1",
      action: "security_findings.update",
    });
  });
});
