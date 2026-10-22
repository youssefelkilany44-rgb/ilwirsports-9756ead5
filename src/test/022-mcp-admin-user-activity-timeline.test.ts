import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminUserActivityTimelineTool from "@/lib/mcp/tools/admin-user-activity-timeline";

const state = vi.hoisted(() => ({
  listUserJourney: vi.fn(),
  getPlayerActivity: vi.fn(),
  requestToken: "admin-session-token",
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(() =>
    new Request("https://ilwirsports.test/mcp", {
      headers: { authorization: `Bearer ${state.requestToken}` },
    }),
  ),
}));

vi.mock("@/lib/admin-user-journey.functions", () => ({
  listUserJourney: state.listUserJourney,
}));

vi.mock("@/lib/admin-player-command.functions", () => ({
  getPlayerActivity: state.getPlayerActivity,
}));

function context(userId: string, token = "admin-session-token"): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => token,
  } as unknown as ToolContext;
}

const targetId = "00000000-0000-4000-8000-000000000001";
const input = {
  user_id: targetId,
  reason: "Resolve the member support case",
  cursor: null,
  journey_limit: 25,
  activity_limit: 100,
};

describe("T051 admin_user_activity_timeline", () => {
  beforeEach(() => {
    state.listUserJourney.mockReset();
    state.getPlayerActivity.mockReset();
    state.requestToken = "admin-session-token";
  });

  afterEach(() => vi.clearAllMocks());

  it("returns the audited journey and activity through the same authenticated request", async () => {
    state.listUserJourney.mockResolvedValue({
      events: [
        {
          occurred_at: "2026-10-20T12:00:00.000Z",
          source: "support_thread",
          id: "event-1",
          kind: "opened",
          label: "Support from member@example.test",
          ref_table: "support_threads",
          ref_id: "thread-1",
          actor: { id: targetId, display_name: "Member One" },
          phone: "+60123456789",
          email: "member@example.test",
        },
        {
          occurred_at: "2026-10-19T12:00:00.000Z",
          source: "analytics_page",
          id: "worship-event",
          kind: "page_view",
          label: "Viewed /deen/salah",
          ref_table: "analytics_events",
          ref_id: "worship-event",
          actor: { id: targetId, display_name: "Member One" },
        },
      ],
      nextCursor: "next-page-cursor",
      sources: ["support_thread", "analytics_page"],
      partial: [],
    });
    state.getPlayerActivity.mockResolvedValue({
      events: [
        {
          ts: "2026-10-21T12:00:00.000Z",
          source: "session_participants",
          action: "Attended (confirmed)",
          status: "attended",
          entity_label: "Weekend football +60123456789",
          entity_href: "/sessions/session-1",
          email: "member@example.test",
          phone: "+60123456789",
        },
      ],
      truncated: false,
      role: "admin",
      canSeeReports: true,
    });

    const result = await adminUserActivityTimelineTool.handler(input, context("admin-user-id"));
    const payload = result.structuredContent as any;

    expect(state.listUserJourney).toHaveBeenCalledTimes(1);
    expect(state.listUserJourney).toHaveBeenCalledWith({
      data: { userId: targetId, cursor: null, limit: 25 },
    });
    expect(state.getPlayerActivity).toHaveBeenCalledTimes(1);
    expect(state.getPlayerActivity).toHaveBeenCalledWith({ data: { userId: targetId, limit: 100 } });
    expect(payload.journey.events).toHaveLength(1);
    expect(payload.journey.events[0].label).toBe("Support from me••••@example.test");
    expect(payload.journey.nextCursor).toBe("next-page-cursor");
    expect(payload.activity.events).toHaveLength(1);
    expect(payload.activity.events[0].entity_label).toBe("Weekend football +••••••••789");
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("member@example.test");
    expect(serialized).not.toContain("+60123456789");
    expect(serialized).not.toContain("/deen");
    expect(serialized).not.toContain("canSeeReports");
  });

  it("returns the server authority refusal for a player without starting the second read", async () => {
    state.listUserJourney.mockRejectedValue(new Error("Admin access required"));

    const result = await adminUserActivityTimelineTool.handler(input, context("player-user-id"));

    expect(result.isError).toBe(true);
    expect((result.structuredContent as any).error.code).toBe("not_permitted");
    expect(state.listUserJourney).toHaveBeenCalledTimes(1);
    expect(state.getPlayerActivity).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("admin-session-token");
  });

  it("refuses a mismatched MCP token and request context before invoking either server function", async () => {
    state.requestToken = "different-session-token";

    const result = await adminUserActivityTimelineTool.handler(input, context("admin-user-id"));

    expect(result.isError).toBe(true);
    expect((result.structuredContent as any).error.code).toBe("auth_context_mismatch");
    expect(state.listUserJourney).not.toHaveBeenCalled();
    expect(state.getPlayerActivity).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("different-session-token");
  });

  it("requires a meaningful reason", () => {
    expect(adminUserActivityTimelineTool.inputSchema!.reason.safeParse("short").success).toBe(false);
    expect(adminUserActivityTimelineTool.inputSchema!.reason.safeParse("Resolve the member support case").success).toBe(true);
  });
});
