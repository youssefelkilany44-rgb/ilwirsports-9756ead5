import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminUserActionTool from "@/lib/mcp/tools/admin-user-action";

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  suspendUser: vi.fn(),
  liftSuspension: vi.fn(),
  setUserRole: vi.fn(),
  classifyAccount: vi.fn(),
  isSuperAdmin: true,
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
}));

vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({
  requestMatchesStaffContext: () => state.contextMatches,
}));

vi.mock("@/lib/admin.functions", () => ({
  suspendUser: state.suspendUser,
  liftSuspension: state.liftSuspension,
  setUserRole: state.setUserRole,
}));

vi.mock("@/lib/admin-player-command.functions", () => ({
  classifyAccount: state.classifyAccount,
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

const invokeUserActionTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminUserActionTool.handler as any)(input, context);

const TARGET_USER_ID = "33333333-3333-4333-8333-333333333333";

describe("T064 MCP admin_user_action", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];
    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
    state.isSuperAdmin = true;

    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      rpc: vi.fn((fnName: string, args: Record<string, unknown>) => {
        if (fnName === "has_role" && args._role === "super_admin") {
          return Promise.resolve({ data: state.isSuperAdmin, error: null });
        }
        return Promise.resolve({ data: false, error: null });
      }),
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

    state.suspendUser.mockReset().mockResolvedValue({ ok: true });
    state.liftSuspension.mockReset().mockResolvedValue({ ok: true });
    state.setUserRole.mockReset().mockResolvedValue({ ok: true });
    state.classifyAccount.mockReset().mockResolvedValue({
      classification: { user_id: TARGET_USER_ID, account_kind: "test" },
    });
  });

  it("refuses a non-admin player before any user action", async () => {
    state.requireAdmin.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const res = await invokeUserActionTool(
      {
        action: "suspend",
        user_id: TARGET_USER_ID,
        reason: "Player trying to suspend another user",
      },
      ctx("player-user-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.suspendUser).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("supports suspend and classify via preview -> confirm_token and writes audit rows", async () => {
    const suspendPreview = await invokeUserActionTool(
      {
        action: "suspend",
        user_id: TARGET_USER_ID,
        reason: "Repeated no-show abuse after warnings",
      },
      ctx(),
    );
    expect(suspendPreview.isError).toBeFalsy();
    const suspendToken = (suspendPreview.structuredContent as any).confirm_token;
    expect(state.suspendUser).not.toHaveBeenCalled();

    const suspendConfirm = await invokeUserActionTool(
      {
        action: "suspend",
        user_id: TARGET_USER_ID,
        reason: "Repeated no-show abuse after warnings",
        confirm_token: suspendToken,
      },
      ctx(),
    );
    expect((suspendConfirm.structuredContent as any).ok).toBe(true);
    expect(state.suspendUser).toHaveBeenCalledWith({
      data: {
        user_id: TARGET_USER_ID,
        reason: "Repeated no-show abuse after warnings",
      },
    });

    const classifyPreview = await invokeUserActionTool(
      {
        action: "classify",
        user_id: TARGET_USER_ID,
        account_kind: "test",
        reason: "Mark seeded QA account as test",
      },
      ctx(),
    );
    const classifyConfirm = await invokeUserActionTool(
      {
        action: "classify",
        user_id: TARGET_USER_ID,
        account_kind: "test",
        reason: "Mark seeded QA account as test",
        confirm_token: (classifyPreview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect((classifyConfirm.structuredContent as any).ok).toBe(true);
    expect(state.classifyAccount).toHaveBeenCalledWith({
      data: {
        userId: TARGET_USER_ID,
        kind: "test",
        reason: "Mark seeded QA account as test",
      },
    });
    expect(state.auditRows).toHaveLength(2);
  });

  it("refuses grant_role and revoke_role when the admin is not a super_admin", async () => {
    state.isSuperAdmin = false;

    const res = await invokeUserActionTool(
      {
        action: "grant_role",
        user_id: TARGET_USER_ID,
        role: "moderator",
        reason: "Attempt role elevation without super_admin",
      },
      ctx("regular-admin-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("super_admin_required");
    expect(state.setUserRole).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("requires two-stage confirmation (confirm_token + second_confirm_token) for super_admin grant_role and revoke_role", async () => {
    const stage1 = await invokeUserActionTool(
      {
        action: "grant_role",
        user_id: TARGET_USER_ID,
        role: "moderator",
        reason: "Grant moderator role to community lead",
      },
      ctx("super-admin-1"),
    );
    expect(stage1.isError).toBeFalsy();
    const s1Body = stage1.structuredContent as any;
    expect(s1Body.mode).toBe("preview");
    expect(s1Body.stage).toBe(1);
    expect(s1Body.requires_second_confirmation).toBe(true);
    expect(state.setUserRole).not.toHaveBeenCalled();

    const stage2 = await invokeUserActionTool(
      {
        action: "grant_role",
        user_id: TARGET_USER_ID,
        role: "moderator",
        reason: "Grant moderator role to community lead",
        confirm_token: s1Body.confirm_token,
      },
      ctx("super-admin-1"),
    );
    expect(stage2.isError).toBeFalsy();
    const s2Body = stage2.structuredContent as any;
    expect(s2Body.mode).toBe("second_confirm_required");
    expect(s2Body.stage).toBe(2);
    expect(s2Body.second_confirm_token).toEqual(expect.any(String));
    expect(state.setUserRole).not.toHaveBeenCalled();

    const stage3 = await invokeUserActionTool(
      {
        action: "grant_role",
        user_id: TARGET_USER_ID,
        role: "moderator",
        reason: "Grant moderator role to community lead",
        confirm_token: s1Body.confirm_token,
        second_confirm_token: s2Body.second_confirm_token,
      },
      ctx("super-admin-1"),
    );
    expect(stage3.isError).toBeFalsy();
    const s3Body = stage3.structuredContent as any;
    expect(s3Body.ok).toBe(true);
    expect(s3Body.mode).toBe("confirmed");
    expect(state.setUserRole).toHaveBeenCalledWith({
      data: {
        user_id: TARGET_USER_ID,
        role: "moderator",
        grant: true,
      },
    });
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]?.row).toMatchObject({
      actor: "admin-user-1",
      action: "user.grant_role",
    });
  });

  it("refuses a replayed confirm_token after the user action already ran", async () => {
    const preview = await invokeUserActionTool(
      { action: "suspend", user_id: TARGET_USER_ID, reason: "Repeated no-show abuse after warnings" },
      ctx(),
    );
    const token = (preview.structuredContent as any).confirm_token;
    const input = {
      action: "suspend",
      user_id: TARGET_USER_ID,
      reason: "Repeated no-show abuse after warnings",
      confirm_token: token,
    };

    const first = await invokeUserActionTool(input, ctx());
    expect((first.structuredContent as any).ok).toBe(true);

    const replay = await invokeUserActionTool(input, ctx());
    expect(replay.isError).toBe(true);
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
    expect(state.suspendUser).toHaveBeenCalledTimes(1);
  });

  it("refuses a confirm_token minted for a different admin", async () => {
    const preview = await invokeUserActionTool(
      { action: "suspend", user_id: TARGET_USER_ID, reason: "Repeated no-show abuse after warnings" },
      ctx("admin-user-1"),
    );
    state.requireAdmin.mockResolvedValueOnce({ ok: true, userId: "admin-user-2" });
    const res = await invokeUserActionTool(
      {
        action: "suspend",
        user_id: TARGET_USER_ID,
        reason: "Repeated no-show abuse after warnings",
        confirm_token: (preview.structuredContent as any).confirm_token,
      },
      ctx("admin-user-2"),
    );
    expect(res.isError).toBe(true);
    expect((res.structuredContent as any).error.code).toBe("confirm_token_invalid");
    expect(state.suspendUser).not.toHaveBeenCalled();
  });

  it("refuses a replayed second_confirm_token on a role change", async () => {
    const s1 = await invokeUserActionTool(
      { action: "grant_role", user_id: TARGET_USER_ID, role: "moderator", reason: "Grant moderator role to community lead" },
      ctx("super-admin-1"),
    );
    const s2 = await invokeUserActionTool(
      {
        action: "grant_role",
        user_id: TARGET_USER_ID,
        role: "moderator",
        reason: "Grant moderator role to community lead",
        confirm_token: (s1.structuredContent as any).confirm_token,
      },
      ctx("super-admin-1"),
    );
    const finalInput = {
      action: "grant_role",
      user_id: TARGET_USER_ID,
      role: "moderator",
      reason: "Grant moderator role to community lead",
      confirm_token: (s1.structuredContent as any).confirm_token,
      second_confirm_token: (s2.structuredContent as any).second_confirm_token,
    };
    expect(((await invokeUserActionTool(finalInput, ctx("super-admin-1"))).structuredContent as any).ok).toBe(true);

    const replay = await invokeUserActionTool(finalInput, ctx("super-admin-1"));
    expect(replay.isError).toBe(true);
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
    expect(state.setUserRole).toHaveBeenCalledTimes(1);
  });

  it("reports ok with audit_failed:true when the audit write fails after the mutation succeeded", async () => {
    state.auditFails = true;
    const preview = await invokeUserActionTool(
      { action: "suspend", user_id: TARGET_USER_ID, reason: "Repeated no-show abuse after warnings" },
      ctx(),
    );
    const res = await invokeUserActionTool(
      {
        action: "suspend",
        user_id: TARGET_USER_ID,
        reason: "Repeated no-show abuse after warnings",
        confirm_token: (preview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).ok).toBe(true);
    expect((res.structuredContent as any).audit_failed).toBe(true);
    expect(state.suspendUser).toHaveBeenCalledTimes(1);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res = await invokeUserActionTool(
      { action: "suspend", user_id: TARGET_USER_ID, reason: "Repeated no-show abuse after warnings" },
      ctx(),
    );
    expect((res.structuredContent as any).error.code).toBe("auth_context_mismatch");
    expect(state.suspendUser).not.toHaveBeenCalled();
  });

  it("throws when the service signing secret is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(
      invokeUserActionTool(
        { action: "suspend", user_id: TARGET_USER_ID, reason: "Repeated no-show abuse after warnings" },
        ctx(),
      ),
    ).rejects.toThrow(/service key not configured/);
  });
});
