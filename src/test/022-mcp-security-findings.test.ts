import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminSecurityFindingsTool from "@/lib/mcp/tools/admin-security-findings";

const state = vi.hoisted(() => ({
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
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

vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({
  requestMatchesStaffContext: () => state.contextMatches,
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

    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        insert: (row: Record<string, unknown>) => {
          if (table === "mcp_confirm_token_uses") {
            const nonce = String(row.nonce);
            if (state.usedNonces.has(nonce)) {
              return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } });
            }
            state.usedNonces.add(nonce);
            return Promise.resolve({ data: null, error: null });
          }
          if (table === "store_audit_log" && state.auditFails) {
            return Promise.resolve({ data: null, error: { code: "XX000", message: "audit down" } });
          }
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

  it("refuses a replayed confirm_token (single-use) for the same action", async () => {
    const input = {"action":"update","id":"77777777-7777-4777-8777-777777777777","status":"ignored","reason":"Ignore finding after review of the log"};
    const preview = await invokeSecurityFindingsTool(input);
    const confirmed = { ...input, confirm_token: (preview.structuredContent as any).confirm_token };
    expect(((await invokeSecurityFindingsTool(confirmed)).structuredContent as any).ok).toBe(true);
    const replay = await invokeSecurityFindingsTool(confirmed);
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
  });

  it("refuses a confirm_token whose parameters changed after preview", async () => {
    const input = {"action":"update","id":"77777777-7777-4777-8777-777777777777","status":"ignored","reason":"Ignore finding after review of the log"};
    const preview = await invokeSecurityFindingsTool(input);
    const res = await invokeSecurityFindingsTool({ ...input, ...{"status":"fixed_in_app"}, confirm_token: (preview.structuredContent as any).confirm_token });
    expect(res.isError).toBe(true);
    expect((res.structuredContent as any).error.code).toMatch(/^confirm_token_/);
  });

  it("refuses a confirm_token minted for another admin", async () => {
    const input = {"action":"update","id":"77777777-7777-4777-8777-777777777777","status":"ignored","reason":"Ignore finding after review of the log"};
    const preview = await invokeSecurityFindingsTool(input, ctx("admin-user-1"));
    state.requireAdmin.mockResolvedValueOnce({ ok: true, userId: "admin-user-2" });
    const res = await invokeSecurityFindingsTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token }, ctx("admin-user-2"));
    expect((res.structuredContent as any).error.code).toBe("confirm_token_invalid");
  });

  it("reports ok with audit_failed:true when the audit write fails after the mutation succeeded", async () => {
    state.auditFails = true;
    const input = {"action":"update","id":"77777777-7777-4777-8777-777777777777","status":"ignored","reason":"Ignore finding after review of the log"};
    const preview = await invokeSecurityFindingsTool(input);
    const res = await invokeSecurityFindingsTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).ok).toBe(true);
    expect((res.structuredContent as any).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res = await invokeSecurityFindingsTool({"action":"list","reason":"List findings for weekly security review"});
    expect((res.structuredContent as any).error.code).toBe("auth_context_mismatch");
  });

  it("throws when the service signing secret is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(invokeSecurityFindingsTool({"action":"update","id":"77777777-7777-4777-8777-777777777777","status":"ignored","reason":"Ignore finding after review of the log"})).rejects.toThrow(/service key not configured/);
  });
});
