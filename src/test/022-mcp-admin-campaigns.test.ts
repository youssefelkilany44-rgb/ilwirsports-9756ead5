import type { ToolContext } from "@lovable.dev/mcp-js";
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
  listBroadcasts: vi.fn(),
  createBroadcast: vi.fn(),
  cancelBroadcast: vi.fn(),
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
  updatedAnnouncements: [] as Array<{ id: string; patch: Record<string, unknown> }>,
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
        update: (patch: Record<string, unknown>) => ({
          eq: (_col: string, id: string) => ({
            select: () => ({
              maybeSingle: () => {
                state.updatedAnnouncements.push({ id, patch });
                return Promise.resolve({
                  data: { id, ...patch },
                  error: null,
                });
              },
            }),
          }),
        }),
      }),
    }));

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
    expect(state.scheduleCampaign).toHaveBeenCalledWith({
      data: { id: campaignId, scheduled_at: "2026-11-01T10:00:00.000Z" },
    });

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
});
