import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  campaign: {
    id: "00000000-0000-4000-8000-000000000101",
    title: "Campaign title",
    body: "Campaign body",
    url: "/store",
    icon_url: null,
    image_url: null,
    audience: { type: "tokens", user_ids: ["00000000-0000-4000-8000-000000000201"] },
    scheduled_at: null,
    status: "queued",
    category: "promos",
  },
  userId: "00000000-0000-4000-8000-000000000201",
  tokenRows: [{ user_id: "00000000-0000-4000-8000-000000000201", token: "device-token" }],
  preferenceRows: [] as Array<Record<string, unknown>>,
  preferenceError: null as { message: string } | null,
  campaignUpdates: [] as Array<Record<string, unknown>>,
  selectedColumns: [] as string[],
  dueCampaignId: null as string | null,
  dueCampaignLimit: null as number | null,
  supportDeliveries: vi.fn(),
  storePaidDeliveries: vi.fn(),
  sendFcmMessage: vi.fn(),
  resolveAudience: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
}));
vi.mock("@/lib/cron-auth.server", () => ({ requireCronAuth: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/support-delivery.server", () => ({ dispatchSupportDeliveries: state.supportDeliveries }));
vi.mock("@/lib/store-paid-delivery.server", () => ({ dispatchStorePaidDeliveries: state.storePaidDeliveries }));
vi.mock("@/lib/error-reporter.server", () => ({ reportServerError: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/fcm.server", () => ({
  fcmConfigStatus: () => ({ serviceAccount: true, projectId: true }),
  sendFcmMessage: state.sendFcmMessage,
}));
vi.mock("@/lib/campaigns.functions", () => ({
  resolveAudienceUserIds: state.resolveAudience,
  isTopicAudience: () => false,
  AudienceSchema: { safeParse: (value: unknown) => ({ success: true, data: value }) },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: state.from } }));

import { Route } from "@/routes/api.public.push-dispatch";

const dispatch = (Route as unknown as {
  server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } };
}).server.handlers.POST;

function makeQuery(table: string) {
  const context: { update?: Record<string, unknown> } = {};
  const query: Record<string, any> = {};
  query.insert = (rows: Array<Record<string, unknown>>) => ({
    select: async () => ({
      data: rows.map((row, index) => ({ id: `history-${index}`, user_id: row.user_id })),
      error: null,
    }),
  });
  query.select = (columns: string) => {
    state.selectedColumns.push(`${table}:${columns}`);
    return query;
  };
  for (const method of ["in", "or", "order"]) query[method] = () => query;
  query.eq = (column: string, value: string) => {
    if (table === "push_campaigns" && column === "id" && !context.update) {
      state.dueCampaignId = value;
    }
    return query;
  };
  query.update = (value: Record<string, unknown>) => {
    context.update = value;
    if (table === "push_campaigns") state.campaignUpdates.push(value);
    return query;
  };
  query.limit = (limit: number) => {
    if (table === "push_campaigns" && !context.update) state.dueCampaignLimit = limit;
    if (table === "push_campaigns") return Promise.resolve({ data: [state.campaign], error: null });
    if (table === "fcm_tokens") return Promise.resolve({ data: state.tokenRows, error: null });
    return Promise.resolve({ data: [], error: null });
  };
  query.maybeSingle = () => Promise.resolve({
    data: context.update?.status === "sending" ? { id: state.campaign.id } : null,
    error: null,
  });
  query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
    const result = table === "profiles_private"
      ? { data: state.preferenceRows, error: state.preferenceError }
      : { data: null, error: null };
    return Promise.resolve(result).then(resolve, reject);
  };
  return query;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-25T15:30:00.000Z"));
  state.preferenceRows = [];
  state.preferenceError = null;
  state.campaignUpdates = [];
  state.selectedColumns = [];
  state.dueCampaignId = null;
  state.dueCampaignLimit = null;
  state.supportDeliveries.mockReset().mockResolvedValue(0);
  state.storePaidDeliveries.mockReset().mockResolvedValue(0);
  state.sendFcmMessage.mockReset().mockResolvedValue({ ok: true });
  state.resolveAudience.mockReset().mockResolvedValue([state.userId]);
  state.from.mockReset();
  state.from.mockImplementation((table: string) => {
    if (table === "fcm_tokens") {
      const query = makeQuery(table);
      query.limit = () => Promise.resolve({ data: state.tokenRows, error: null });
      return query;
    }
    return makeQuery(table);
  });
});

afterEach(() => vi.useRealTimers());

describe("push campaign preference enforcement", () => {
  it("limits an immediate dispatch ping to the campaign it names", async () => {
    state.preferenceRows = [
      {
        id: state.userId,
        notif_promos: true,
        notif_minimal_mode: false,
      },
    ];
    const response = await dispatch({
      request: new Request(`https://ilwirsports.app/api/public/push-dispatch?campaign_id=${state.campaign.id}`),
    });

    expect(response.status).toBe(200);
    expect(state.dueCampaignId).toBe(state.campaign.id);
    expect(state.dueCampaignLimit).toBe(1);
    expect(state.sendFcmMessage).toHaveBeenCalledTimes(1);
    expect(state.supportDeliveries).not.toHaveBeenCalled();
    expect(state.storePaidDeliveries).not.toHaveBeenCalled();
  });

  it("rejects a malformed campaign id before reading or dispatching due campaigns", async () => {
    const response = await dispatch({
      request: new Request("https://ilwirsports.app/api/public/push-dispatch?campaign_id=not-a-uuid"),
    });

    expect(response.status).toBe(400);
    expect(state.from).not.toHaveBeenCalled();
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
  });

  it("records a skip instead of sending to a quiet-hour recipient", async () => {
    state.preferenceRows = [{
      id: state.userId,
      notif_promos: true,
      notif_minimal_mode: false,
      notif_quiet_start: "22:00:00",
      notif_quiet_end: "07:00:00",
      reminder_timezone: "Asia/Kuala_Lumpur",
    }];

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      results: [{ id: state.campaign.id, sent: 0, failed: 0, skipped: 1 }],
    });
    expect(state.selectedColumns.find((columns) => columns.startsWith("profiles_private:"))).toContain(
      "notif_quiet_start,notif_quiet_end,reminder_timezone",
    );
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
    expect(state.campaignUpdates.at(-1)).toMatchObject({ status: "sent", sent_count: 0, delivered_count: 0 });
  });

  it("does not send when the user's opt-out preference is false", async () => {
    state.preferenceRows = [{ id: state.userId, notif_promos: false, notif_minimal_mode: false }];

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ results: [{ sent: 0, skipped: 1 }] });
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
  });

  it("does not send a promo when the preference row is missing", async () => {
    state.preferenceRows = [];

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ results: [{ sent: 0, skipped: 1 }] });
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
  });

  it("requeues without sending if recipient preferences cannot be read", async () => {
    state.preferenceError = { message: "database unavailable" };

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      reason: "campaign_recipient_preferences_unavailable",
      dispatched: 0,
    });
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
    expect(state.campaignUpdates.at(-1)).toMatchObject({
      status: "scheduled",
      sent_at: null,
      error: "recipient_preferences_unavailable",
    });
  });
});
