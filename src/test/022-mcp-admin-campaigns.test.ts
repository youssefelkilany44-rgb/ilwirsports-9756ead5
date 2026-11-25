import type { ToolContext } from "@lovable.dev/mcp-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import adminCampaignActionTool from "@/lib/mcp/tools/admin-campaign-action";

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  listMonitoring: vi.fn(),
  createCampaign: vi.fn(),
  updateCampaign: vi.fn(),
  cancelCampaign: vi.fn(),
  scheduleCampaign: vi.fn(),
  pushApproval: vi.fn(),
  listBroadcasts: vi.fn(),
  createBroadcast: vi.fn(),
  cancelBroadcast: vi.fn(),
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
  updatedAnnouncements: [] as Array<{ id: string; patch: Record<string, unknown>; status: string }>,
  announcementIsDraft: true,
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
  targetUserExists: true,
  targetLookupError: null as { message: string } | null,
  profileLookups: [] as string[],
}));

vi.mock("@/lib/campaigns.functions", () => ({
  AudienceSchema: z.object({
    type: z.enum(["all", "role", "city", "club", "session", "topic"]).default("all"),
    role: z.string().optional(),
    city: z.string().optional(),
    club_id: z.string().uuid().optional(),
    session_id: z.string().uuid().optional(),
    topic: z.string().optional(),
  }),
  listMonitoring: state.listMonitoring,
  createCampaign: state.createCampaign,
  updateCampaign: state.updateCampaign,
  cancelCampaign: state.cancelCampaign,
  scheduleCampaign: state.scheduleCampaign,
}));

vi.mock("@/lib/push-campaign-approval.server", () => ({ runPushCampaignApproval: state.pushApproval }));

vi.mock("@/lib/broadcasts.functions", () => ({
  listBroadcasts: state.listBroadcasts,
  createBroadcast: state.createBroadcast,
  cancelBroadcast: state.cancelBroadcast,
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

const invokeCampaignTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminCampaignActionTool.handler as any)(input, context);

describe("T062 MCP admin_campaign_action", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];
    state.updatedAnnouncements = [];
    state.announcementIsDraft = true;
    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
    state.targetUserExists = true;
    state.targetLookupError = null;
    state.profileLookups = [];

    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        select: () => ({
          eq: (_column: string, id: string) => ({
            maybeSingle: async () => {
              if (table === "push_campaigns") return { data: { id, title: "Saved title", body: "Saved body", url: "/notifications", category: "messages", audience: { type: "all" }, deep_link_target: { type: "notifications", id: null }, is_test: false, status: "draft" }, error: null };
              state.profileLookups.push(id);
              return {
                data: state.targetUserExists ? { id } : null,
                error: state.targetLookupError,
              };
            },
          }),
        }),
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
        update: (patch: Record<string, unknown>) => ({
          eq: (_col: string, id: string) => ({
            eq: (_statusCol: string, status: string) => ({
              select: () => ({
                maybeSingle: () => {
                  state.updatedAnnouncements.push({ id, patch, status });
                  if (!state.announcementIsDraft) return Promise.resolve({ data: null, error: null });
                  return Promise.resolve({
                    data: { id, ...patch },
                    error: null,
                  });
                },
              }),
            }),
          }),
        }),
      }),
    }));

    state.pushApproval.mockReset().mockImplementation(async (_actor: string, args: any) => args.confirm_token
      ? { state: "confirmed", campaign_id: args.id, campaign_status: args.scheduled_at ? "scheduled" : "queued", scheduled_at: args.scheduled_at, approved_recipients: 1, replayed: false }
      : { state: "preview", confirm_token: "exact-push-preview", preview: { campaign_id: args.id, eligible_recipients: 1, activation: "enabled" } });
    state.listMonitoring.mockReset().mockResolvedValue({
      campaigns: [{ id: "11111111-1111-4111-8111-111111111111", title: "Ramadan Cup" }],
      stats: {},
      logs: [],
      pushTotal: 10,
      pushActive: 8,
    });
    state.listBroadcasts.mockReset().mockResolvedValue([
      { id: "22222222-2222-4222-8222-222222222222", title: "Season Launch" },
    ]);
    state.createCampaign.mockReset().mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      status: "draft",
    });
    state.updateCampaign.mockReset().mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      status: "draft",
    });
    state.cancelCampaign.mockReset().mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      status: "cancelled",
    });
    state.scheduleCampaign.mockReset().mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      status: "queued",
    });
    state.createBroadcast.mockReset().mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      status: "scheduled",
      recipient_count: 25,
    });
    state.cancelBroadcast.mockReset().mockResolvedValue({ ok: true });
  });

  it("refuses a non-admin player before touching campaigns or announcements", async () => {
    state.requireAdmin.mockResolvedValueOnce({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const res = await invokeCampaignTool(
      {
        action: "create",
        reason: "Attempt campaign creation as player",
        title: "Unauthorized Promo",
        body: "Should be blocked",
      },
      ctx("player-user-1"),
    );

    expect(res.isError).toBe(true);
    expect((res.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.createCampaign).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);
  });

  it("lists campaigns and broadcasts for an admin", async () => {
    const res = await invokeCampaignTool(
      {
        action: "list",
        reason: "Inspect active campaigns and announcements",
        limit: 25,
      },
      ctx(),
    );

    expect(res.isError).toBeFalsy();
    const body = res.structuredContent as any;
    expect(body.ok).toBe(true);
    expect(body.monitoring.campaigns).toHaveLength(1);
    expect(body.broadcasts).toHaveLength(1);
  });

  it("enforces two-step preview -> confirm_token for campaign create and writes an audit row", async () => {
    const previewRes = await invokeCampaignTool(
      {
        action: "create",
        reason: "Create weekend futsal push campaign",
        title: "Weekend Futsal Drop",
        body: "Join Friday night sessions in KL.",
        category: "sessions",
      },
      ctx(),
    );

    expect(previewRes.isError).toBeFalsy();
    const previewBody = previewRes.structuredContent as any;
    expect(previewBody.mode).toBe("preview");
    expect(previewBody.confirm_token).toEqual(expect.any(String));
    expect(state.createCampaign).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(0);

    const confirmRes = await invokeCampaignTool(
      {
        action: "create",
        reason: "Create weekend futsal push campaign",
        title: "Weekend Futsal Drop",
        body: "Join Friday night sessions in KL.",
        category: "sessions",
        confirm_token: previewBody.confirm_token,
      },
      ctx(),
    );

    expect(confirmRes.isError).toBeFalsy();
    const confirmBody = confirmRes.structuredContent as any;
    expect(confirmBody.ok).toBe(true);
    expect(confirmBody.mode).toBe("confirmed");
    expect(state.createCampaign).toHaveBeenCalledTimes(1);
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]?.table).toBe("store_audit_log");
    expect(state.auditRows[0]?.row).toMatchObject({
      actor: "admin-user-1",
      action: "campaign.create",
    });
  });

  it("previews and confirms a push message to one real user only", async () => {
    const targetUserId = "33333333-3333-4333-8333-333333333333";
    const args = {
      action: "send_user_message",
      target_user_id: targetUserId,
      title: "Account update",
      body: "Your session settings were updated.",
      url: "/notifications",
      reason: "Send the requested account update",
    };
    const preview = await invokeCampaignTool(args, ctx());
    const previewData = preview.structuredContent as any;

    expect(preview.isError).toBeFalsy();
    expect(previewData.mode).toBe("preview");
    expect(previewData.preview).toMatchObject({
      target_user_id: targetUserId,
      audience: { type: "tokens", user_ids: [targetUserId] },
      category: "messages",
      send_now: true,
    });
    expect(state.createCampaign).not.toHaveBeenCalled();

    state.createCampaign.mockResolvedValueOnce({
      id: "11111111-1111-4111-8111-111111111111",
      status: "queued",
    });
    const confirmed = await invokeCampaignTool({ ...args, confirm_token: previewData.confirm_token }, ctx());
    const result = confirmed.structuredContent as any;
    expect(confirmed.isError).toBeFalsy();
    expect(result.mode).toBe("confirmed");
    expect(result.result).toMatchObject({ status: "draft", channel: "push", approval_required: true, push_approval: { state: "preview", confirm_token: "exact-push-preview" } });
    expect(state.profileLookups).toEqual([targetUserId, targetUserId]);
    expect(state.createCampaign).toHaveBeenCalledWith({
      data: {
        campaign: {
          title: "Account update",
          body: "Your session settings were updated.",
          url: "/notifications",
          category: "messages",
          audience: { type: "tokens", user_ids: [targetUserId] },
          deep_link_target: { type: "notifications", id: null },
          scheduled_at: null,
          is_test: false,
        },
        sendNow: false,
      },
    });
    expect(state.auditRows.at(-1)?.row).toMatchObject({
      action: "campaign.send_user_message",
      actor: "admin-user-1",
    });
  });

  it("refuses a missing target and PII-bearing custom message before issuing confirmation", async () => {
    const args = {
      action: "send_user_message",
      target_user_id: "33333333-3333-4333-8333-333333333333",
      title: "Account update",
      body: "Your session settings were updated.",
      reason: "Send the requested account update",
    };
    state.targetUserExists = false;
    const missing = await invokeCampaignTool(args, ctx());
    expect(missing.structuredContent?.error?.code).toBe("user_not_found");
    expect(state.createCampaign).not.toHaveBeenCalled();

    state.targetUserExists = true;
    const pii = await invokeCampaignTool({
      ...args,
      body: "Contact the player at user@example.com",
    }, ctx());
    expect(pii.structuredContent?.error?.code).toBe("invalid_input");
    expect(state.createCampaign).not.toHaveBeenCalled();
  });

  it("documents the one-user push, preference flow, and audited capability", () => {
    const instructions = readFileSync(join(process.cwd(), "src/lib/mcp/index.ts"), "utf8");
    const matrix = readFileSync(
      join(process.cwd(), "specs/005-mcp-staff-operations/capability-matrix.md"),
      "utf8",
    );
    expect(instructions).toContain("admin_campaign_action(action=send_user_message)");
    expect(instructions).toContain("no email is sent by this action");
    expect(matrix).toMatch(/`admin_campaign_action`[^\n]*one-user push via messages preferences and quiet hours/);
  });

  it("supports schedule, cancel, create_announcement, and update_announcement after preview confirmation", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const schedPreview = await invokeCampaignTool(
      {
        action: "schedule",
        campaign_id: campaignId,
        scheduled_at: "2026-11-01T10:00:00.000Z",
        reason: "Schedule futsal reminder campaign",
      },
      ctx(),
    );
    const schedToken = (schedPreview.structuredContent as any).confirm_token;

    const schedConfirm = await invokeCampaignTool(
      {
        action: "schedule",
        campaign_id: campaignId,
        scheduled_at: "2026-11-01T10:00:00.000Z",
        reason: "Schedule futsal reminder campaign",
        confirm_token: schedToken,
      },
      ctx(),
    );
    expect((schedConfirm.structuredContent as any).ok).toBe(true);
    expect(state.scheduleCampaign).not.toHaveBeenCalled();
    expect(state.pushApproval).toHaveBeenLastCalledWith("admin-user-1", { id: campaignId, scheduled_at: "2026-11-01T10:00:00.000Z", confirm_token: "exact-push-preview" });

    const annPreview = await invokeCampaignTool(
      {
        action: "create_announcement",
        title: "Maintenance Window Notice",
        body: "Scheduled maintenance tonight.",
        broadcast_audience: { onboardedOnly: true },
        reason: "Announce maintenance window to onboarded players",
      },
      ctx(),
    );
    const annToken = (annPreview.structuredContent as any).confirm_token;

    const annConfirm = await invokeCampaignTool(
      {
        action: "create_announcement",
        title: "Maintenance Window Notice",
        body: "Scheduled maintenance tonight.",
        broadcast_audience: { onboardedOnly: true },
        reason: "Announce maintenance window to onboarded players",
        confirm_token: annToken,
      },
      ctx(),
    );
    expect((annConfirm.structuredContent as any).ok).toBe(true);
    expect(state.createBroadcast).toHaveBeenCalledTimes(1);

    const announcementId = "22222222-2222-4222-8222-222222222222";
    const updAnnPreview = await invokeCampaignTool(
      {
        action: "update_announcement",
        announcement_id: announcementId,
        title: "Updated Maintenance Notice",
        reason: "Clarify maintenance window end time",
      },
      ctx(),
    );
    const updAnnConfirm = await invokeCampaignTool(
      {
        action: "update_announcement",
        announcement_id: announcementId,
        title: "Updated Maintenance Notice",
        reason: "Clarify maintenance window end time",
        confirm_token: (updAnnPreview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect((updAnnConfirm.structuredContent as any).ok).toBe(true);
    expect(state.updatedAnnouncements).toHaveLength(1);
    expect(state.auditRows).toHaveLength(3);
  });

  it("only edits draft announcements (status filter) and refuses a non-draft row", async () => {
    state.announcementIsDraft = false;
    const input = { action: "update_announcement", announcement_id: "22222222-2222-4222-8222-222222222222", title: "Locked notice", reason: "Try to edit a sent announcement" };
    const preview = await invokeCampaignTool(input, ctx());
    const res = await invokeCampaignTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token }, ctx());
    expect(res.isError).toBe(true);
    expect((res.structuredContent as any).error.code).toBe("campaign_action_failed");
    expect(state.updatedAnnouncements[0]?.status).toBe("draft");
  });

  it("refuses a javascript: or protocol-relative announcement link and accepts https:// and internal paths", async () => {
    const base = { action: "update_announcement", announcement_id: "22222222-2222-4222-8222-222222222222", reason: "Fix the announcement call-to-action link" };
    const bad = await invokeCampaignTool({ ...base, url: "javascript:alert(1)" }, ctx());
    expect((bad.structuredContent as any).error.code).toBe("invalid_input");
    const protoRel = await invokeCampaignTool({ ...base, url: "//evil.example/path" }, ctx());
    expect((protoRel.structuredContent as any).error.code).toBe("invalid_input");
    const https = await invokeCampaignTool({ ...base, url: "https://ilwirsports.app/store" }, ctx());
    expect(https.isError).toBeFalsy();
    const internal = await invokeCampaignTool({ ...base, url: "/sessions" }, ctx());
    expect(internal.isError).toBeFalsy();
  });

  it("refuses a blank broadcast audience and an everyone audience without confirm_mass_send", async () => {
    const base = { action: "update_announcement", announcement_id: "22222222-2222-4222-8222-222222222222", reason: "Retarget the announcement audience" };
    const blank = await invokeCampaignTool({ ...base, broadcast_audience: {} }, ctx());
    expect((blank.structuredContent as any).error.code).toBe("invalid_input");
    const everyone = await invokeCampaignTool({ ...base, broadcast_audience: { everyone: true } }, ctx());
    expect((everyone.structuredContent as any).error.code).toBe("invalid_input");
    const confirmed = await invokeCampaignTool({ ...base, broadcast_audience: { everyone: true }, confirm_mass_send: true }, ctx());
    expect(confirmed.isError).toBeFalsy();
  });

  it("refuses a replayed confirm_token for an announcement update", async () => {
    const input = { action: "update_announcement", announcement_id: "22222222-2222-4222-8222-222222222222", title: "Updated Maintenance Notice", reason: "Clarify maintenance window end time" };
    const preview = await invokeCampaignTool(input, ctx());
    const confirmed = { ...input, confirm_token: (preview.structuredContent as any).confirm_token };
    expect(((await invokeCampaignTool(confirmed, ctx())).structuredContent as any).ok).toBe(true);
    const replay = await invokeCampaignTool(confirmed, ctx());
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
    expect(state.updatedAnnouncements).toHaveLength(1);
  });

  it("reports ok with audit_failed:true when the audit write fails after the announcement update", async () => {
    state.auditFails = true;
    const input = { action: "update_announcement", announcement_id: "22222222-2222-4222-8222-222222222222", title: "Updated Maintenance Notice", reason: "Clarify maintenance window end time" };
    const preview = await invokeCampaignTool(input, ctx());
    const res = await invokeCampaignTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token }, ctx());
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res = await invokeCampaignTool({ action: "list", reason: "Review campaign monitoring for the week" }, ctx());
    expect((res.structuredContent as any).error.code).toBe("auth_context_mismatch");
  });

  it("keeps create-and-send as a saved draft until canonical push approval", async () => {
    const args = { action: "create", title: "Training update", body: "See current products.", send_now: true, reason: "Announce the reviewed training update" };
    const preview = await invokeCampaignTool(args);
    const result = await invokeCampaignTool({ ...args, confirm_token: preview.structuredContent.confirm_token });
    expect(result.structuredContent.result).toMatchObject({ status: "draft", draft_saved: true, approval_required: true, push_approval: { state: "preview" } });
    expect(state.createCampaign.mock.calls[0][0].data.sendNow).toBe(false);
    expect(state.createCampaign.mock.calls[0][0].data.campaign.scheduled_at).toBeNull();
    expect(state.scheduleCampaign).not.toHaveBeenCalled();
  });

  it("reports the committed draft when push approval is unavailable", async () => {
    const args = { action: "create", title: "Training update", body: "See current products.", send_now: true, reason: "Announce the reviewed training update" };
    const preview = await invokeCampaignTool(args);
    state.pushApproval.mockRejectedValueOnce(new Error("not deployed"));
    const result = await invokeCampaignTool({ ...args, confirm_token: preview.structuredContent.confirm_token });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.result).toMatchObject({ status: "draft", draft_saved: true, approval_state: "unavailable" });
    expect(state.createCampaign).toHaveBeenCalledTimes(1);
  });

  it("routes next-tick approval through the bound service without spending a generic nonce", async () => {
    const input = { action: "schedule", campaign_id: "11111111-1111-4111-8111-111111111111", scheduled_at: null, reason: "Approve the exact saved campaign" };
    const preview = await invokeCampaignTool(input);
    expect(preview.structuredContent.mode).toBe("preview");
    const confirmed = await invokeCampaignTool({ ...input, confirm_token: preview.structuredContent.confirm_token });
    expect(confirmed.structuredContent.mode).toBe("confirmed");
    expect(state.usedNonces.size).toBe(0);
    expect(state.scheduleCampaign).not.toHaveBeenCalled();
    expect(state.pushApproval).toHaveBeenLastCalledWith("admin-user-1", { id: input.campaign_id, scheduled_at: null, confirm_token: "exact-push-preview" });
  });

  it("refuses hidden content edits during schedule approval", async () => {
    const result = await invokeCampaignTool({ action: "schedule", campaign_id: "11111111-1111-4111-8111-111111111111", scheduled_at: null, title: "Changed after preview", reason: "Approve the exact saved campaign" });
    expect(result.structuredContent.error.code).toBe("invalid_input");
    expect(state.pushApproval).not.toHaveBeenCalled();
  });

  it("retains persisted draft fields in the actual nested update contract", async () => {
    const input = { action: "update", campaign_id: "11111111-1111-4111-8111-111111111111", title: "New title", reason: "Clarify the saved campaign title" };
    const preview = await invokeCampaignTool(input);
    const result = await invokeCampaignTool({ ...input, confirm_token: preview.structuredContent.confirm_token });
    expect(result.isError).toBeFalsy();
    expect(state.updateCampaign).toHaveBeenCalledWith({ data: { id: input.campaign_id, campaign: { title: "New title", body: "Saved body", url: "/notifications", category: "messages", audience: { type: "all" }, deep_link_target: { type: "notifications", id: null }, scheduled_at: null, is_test: false } } });
  });

  it("throws when the service signing secret is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(
      invokeCampaignTool({ action: "cancel", campaign_id: "11111111-1111-4111-8111-111111111111", reason: "Cancel the duplicate campaign" }, ctx()),
    ).rejects.toThrow(/service key not configured/);
  });
});