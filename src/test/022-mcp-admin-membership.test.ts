import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminMembershipActionTool from "@/lib/mcp/tools/admin-membership-action";

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  adminListMemberships: vi.fn(),
  adminListPendingIntents: vi.fn(),
  adminMembershipKpis: vi.fn(),
  adminGrantMembership: vi.fn(),
  adminGrantTimedMembership: vi.fn(),
  adminRevokeMembership: vi.fn(),
  adminResetTestMembership: vi.fn(),
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
}));

vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({
  requestMatchesStaffContext: () => state.contextMatches,
}));

vi.mock("@/lib/membership-admin.functions", () => ({
  adminListMemberships: state.adminListMemberships,
  adminListPendingIntents: state.adminListPendingIntents,
  adminMembershipKpis: state.adminMembershipKpis,
  adminGrantMembership: state.adminGrantMembership,
  adminGrantTimedMembership: state.adminGrantTimedMembership,
  adminRevokeMembership: state.adminRevokeMembership,
  adminResetTestMembership: state.adminResetTestMembership,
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

const TARGET_USER_ID = "44444444-4444-4444-8444-444444444444";

const invokeMembershipTool = (input: Record<string, unknown>, context: ToolContext = ctx()) =>
  (adminMembershipActionTool.handler as any)(input, context);

describe("T061 MCP admin_membership_action", () => {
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

    state.adminListMemberships.mockReset().mockResolvedValue([
      {
        user_id: TARGET_USER_ID,
        tier: "pro",
        status: "active",
        period_end: "2026-12-01T00:00:00Z",
      },
    ]);
    state.adminMembershipKpis.mockReset().mockResolvedValue({
      active_total: 12,
      mrr_cents: null,
      mrr_basis: "unavailable_no_reconciled_recurring_payment_ledger",
    });
    state.adminListPendingIntents.mockReset().mockResolvedValue([
      {
        id: "intent-1",
        user_id: TARGET_USER_ID,
        tier: "elite",
        status: "pending",
      },
    ]);
    state.adminGrantMembership.mockReset().mockResolvedValue({ ok: true });
    state.adminGrantTimedMembership.mockReset().mockResolvedValue({ ok: true, expires_at: "2026-12-01T00:00:00Z" });
    state.adminRevokeMembership.mockReset().mockResolvedValue({ ok: true });
    state.adminResetTestMembership.mockReset().mockResolvedValue({ ok: true });
  });

  it("refuses a non-admin player before viewing or mutating memberships", async () => {
    state.requireAdmin.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const res = await (adminMembershipActionTool as any).handler(
      {
        action: "grant",
        user_id: TARGET_USER_ID,
        tier: "elite",
        reason: "Player attempting to self-grant elite tier",
      },
      ctx("player-user-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.adminGrantMembership).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("returns memberships, KPIs, and pending manual intents on action='view'", async () => {
    const res = await (adminMembershipActionTool as any).handler(
      {
        action: "view",
        user_id: TARGET_USER_ID,
        reason: "Inspect member billing status before support adjustment",
      },
      ctx(),
    );

    expect(res.isError).toBeFalsy();
    const body = res.structuredContent as any;
    expect(body.ok).toBe(true);
    expect(body.action).toBe("view");
    expect(body.kpis).toEqual({ active_total: 12, mrr_cents: null, mrr_basis: "unavailable_no_reconciled_recurring_payment_ledger" });
    expect(body.memberships).toHaveLength(1);
    expect(body.pending_intents).toHaveLength(1);
    expect(state.adminListMemberships).toHaveBeenCalled();
    expect(state.adminMembershipKpis).toHaveBeenCalled();
    expect(state.adminListPendingIntents).toHaveBeenCalled();
  });

  it("supports grant, revoke, and reset_test via preview -> confirm_token and writes audit rows", async () => {
    const handler = (adminMembershipActionTool as any).handler;
    const grantPreview = await handler(
      {
        action: "grant",
        user_id: TARGET_USER_ID,
        tier: "elite",
        cycle: "yearly",
        reason: "Manual bank transfer verified by finance",
      },
      ctx(),
    );
    expect(grantPreview.isError).toBeFalsy();
    const grantToken = (grantPreview.structuredContent as any).confirm_token;
    expect(state.adminGrantMembership).not.toHaveBeenCalled();

    const grantConfirm = await handler(
      {
        action: "grant",
        user_id: TARGET_USER_ID,
        tier: "elite",
        cycle: "yearly",
        reason: "Manual bank transfer verified by finance",
        confirm_token: grantToken,
      },
      ctx(),
    );
    expect(grantConfirm.isError).toBeFalsy();
    expect((grantConfirm.structuredContent as any).ok).toBe(true);
    expect(state.adminGrantMembership).toHaveBeenCalledWith({
      data: {
        user_id: TARGET_USER_ID,
        tier: "elite",
        cycle: "yearly",
        note: "Manual bank transfer verified by finance",
      },
    });

    const revokePreview = await handler(
      {
        action: "revoke",
        user_id: TARGET_USER_ID,
        tier: "elite",
        hard: true,
        reason: "Refund processed per customer support ticket",
      },
      ctx(),
    );
    const revokeConfirm = await handler(
      {
        action: "revoke",
        user_id: TARGET_USER_ID,
        tier: "elite",
        hard: true,
        reason: "Refund processed per customer support ticket",
        confirm_token: (revokePreview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect((revokeConfirm.structuredContent as any).ok).toBe(true);
    expect(state.adminRevokeMembership).toHaveBeenCalledWith({
      data: {
        user_id: TARGET_USER_ID,
        tier: "elite",
        hard: true,
        note: "Refund processed per customer support ticket",
      },
    });

    const resetPreview = await handler(
      {
        action: "reset_test",
        user_id: TARGET_USER_ID,
        reason: "Reset QA test account back to free tier",
      },
      ctx(),
    );
    const resetConfirm = await handler(
      {
        action: "reset_test",
        user_id: TARGET_USER_ID,
        reason: "Reset QA test account back to free tier",
        confirm_token: (resetPreview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect((resetConfirm.structuredContent as any).ok).toBe(true);
    expect(state.adminResetTestMembership).toHaveBeenCalledWith({
      data: {
        user_id: TARGET_USER_ID,
        note: "Reset QA test account back to free tier",
      },
    });

    expect(state.auditRows).toHaveLength(3);
    expect(state.auditRows.map((r) => r.row.action)).toEqual([
      "membership.grant",
      "membership.revoke",
      "membership.reset_test",
    ]);
  });

  it("MCP timed grants bind kind/unit/quantity into single-use confirmation", async () => {
    const reason = "Owner requested a fourteen-day trial for outreach";
    const vars = { action: "grant", user_id: TARGET_USER_ID, tier: "pro",
      grant_kind: "trial", grant_unit: "days", grant_quantity: 14, reason };
    const preview = await invokeMembershipTool(vars);
    expect(preview.isError).toBeFalsy();
    expect((preview.structuredContent as any).preview.grant_quantity).toBe(14);
    const token = (preview.structuredContent as any).confirm_token;
    const changed = await invokeMembershipTool({ ...vars, grant_quantity: 30, confirm_token: token });
    expect(changed.isError).toBe(true);
    expect(state.adminGrantTimedMembership).not.toHaveBeenCalled();
    const applied = await invokeMembershipTool({ ...vars, confirm_token: token });
    expect((applied.structuredContent as any).ok).toBe(true);
    expect(state.adminGrantTimedMembership).toHaveBeenCalledWith({
      data: expect.objectContaining({
        user_id: TARGET_USER_ID, tier: "pro", kind: "trial",
        unit: "days", quantity: 14, request_id: expect.any(String),
      }),
    });
    expect(state.adminGrantMembership).not.toHaveBeenCalled();
    const replay = await invokeMembershipTool({ ...vars, confirm_token: token });
    expect(replay.isError).toBe(true);
    expect(state.adminGrantTimedMembership).toHaveBeenCalledTimes(1);
  });

  it("refuses invalid grant periods before issuing a confirmation token", async () => {
    const reason = "Safety test of invalid month or trial duration";
    const tooLong = await invokeMembershipTool({
      action: "grant", user_id: TARGET_USER_ID, tier: "plus",
      grant_unit: "months", grant_quantity: 13, reason,
    });
    expect((tooLong.structuredContent as any).error.code).toBe("invalid_grant_duration");
    const badTrial = await invokeMembershipTool({
      action: "grant", user_id: TARGET_USER_ID, tier: "plus",
      grant_kind: "trial", grant_unit: "days", grant_quantity: 31, reason,
    });
    expect((badTrial.structuredContent as any).error.code).toBe("invalid_trial_duration");
  });

  it("refuses a replayed confirm_token and keeps the grant to a single execution", async () => {
    const reason = "Grant plus membership for community pilot";
    const preview = await invokeMembershipTool({ action: "grant", user_id: TARGET_USER_ID, tier: "plus", reason });
    const input = {
      action: "grant",
      user_id: TARGET_USER_ID,
      tier: "plus",
      reason,
      confirm_token: (preview.structuredContent as any).confirm_token,
    };
    expect(((await invokeMembershipTool(input)).structuredContent as any).ok).toBe(true);

    const replay = await invokeMembershipTool(input);
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
    expect(state.adminGrantMembership).toHaveBeenCalledTimes(1);
  });

  it("refuses a confirm_token minted for another admin", async () => {
    const reason = "Grant plus membership for community pilot";
    const preview = await invokeMembershipTool({ action: "grant", user_id: TARGET_USER_ID, tier: "plus", reason });
    state.requireAdmin.mockResolvedValueOnce({ ok: true, userId: "admin-user-2" });
    const res = await invokeMembershipTool(
      { action: "grant", user_id: TARGET_USER_ID, tier: "plus", reason, confirm_token: (preview.structuredContent as any).confirm_token },
      ctx("admin-user-2"),
    );
    expect((res.structuredContent as any).error.code).toBe("confirm_token_invalid");
    expect(state.adminGrantMembership).not.toHaveBeenCalled();
  });

  it("reports ok with audit_failed:true when the audit write fails after the grant succeeded", async () => {
    state.auditFails = true;
    const reason = "Grant plus membership for community pilot";
    const preview = await invokeMembershipTool({ action: "grant", user_id: TARGET_USER_ID, tier: "plus", reason });
    const res = await invokeMembershipTool({
      action: "grant",
      user_id: TARGET_USER_ID,
      tier: "plus",
      reason,
      confirm_token: (preview.structuredContent as any).confirm_token,
    });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).ok).toBe(true);
    expect((res.structuredContent as any).audit_failed).toBe(true);
    expect(state.adminGrantMembership).toHaveBeenCalledTimes(1);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res = await invokeMembershipTool({ action: "view", reason: "Check membership KPIs for weekly review" });
    expect((res.structuredContent as any).error.code).toBe("auth_context_mismatch");
    expect(state.adminListMemberships).not.toHaveBeenCalled();
  });

  it("throws when the service signing secret is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(
      invokeMembershipTool({ action: "grant", user_id: TARGET_USER_ID, tier: "plus", reason: "Grant plus membership for community pilot" }),
    ).rejects.toThrow(/service key not configured/);
  });
});
