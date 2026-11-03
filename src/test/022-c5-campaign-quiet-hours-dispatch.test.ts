import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  campaign: {
    id: "00000000-0000-4000-8000-000000000101",
    title: "Campaign title",
    body: "Campaign body",
    url: "/store",
    icon_url: null,
    image_url: null,
    audience: { type: "tokens", user_ids: ["00000000-0000-4000-8000-000000000201"] } as Record<string, unknown>,
    scheduled_at: null,
    status: "queued",
    category: "promos",
    deep_link_target: null as Record<string, unknown> | null,
  },
  userId: "00000000-0000-4000-8000-000000000201",
  tokenRows: [{ user_id: "00000000-0000-4000-8000-000000000201", token: "device-token" }],
  preferenceRows: [] as Array<Record<string, unknown>>,
  preferenceError: null as { message: string } | null,
  campaignUpdates: [] as Array<Record<string, unknown>>,
  historyInsertInputs: [] as Array<Array<Record<string, unknown>>>,
  historyInsertError: null as { message: string } | null,
  reservationError: null as { message: string } | null,
  reservationReason: "reserved",
  reservationCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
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
  isTopicAudience: (audience: unknown) =>
    Boolean(audience && typeof audience === "object" && (audience as { type?: unknown }).type === "topic"),
  AudienceSchema: { safeParse: (value: unknown) => ({ success: true, data: value }) },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: state.from,
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name !== "reserve_promo_delivery_slots") return { data: null, error: null };
      state.reservationCalls.push({ name, args });
      if (state.reservationError) return { data: null, error: state.reservationError };
      const userIds = args.p_user_ids as string[];
      return {
        data: userIds.map((user_id) => ({
          user_id,
          allowed: state.reservationReason === "reserved",
          reason: state.reservationReason,
        })),
        error: null,
      };
    },
  },
}));

import { Route } from "@/routes/api.public.push-dispatch";

const dispatch = (Route as unknown as {
  server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } };
}).server.handlers.POST;

function makeQuery(table: string) {
  const context: { update?: Record<string, unknown> } = {};
  const query: Record<string, any> = {};
  query.insert = (rows: Array<Record<string, unknown>>) => {
    if (table === "notification_history") state.historyInsertInputs.push(rows);
    return {
      select: async () => ({
        data: rows.map((row, index) => ({ id: `history-${index}`, user_id: row.user_id })),
        error: table === "notification_history" ? state.historyInsertError : null,
      }),
    };
  };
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
  state.campaign.category = "promos";
  state.campaign.deep_link_target = null;
  state.campaign.audience = { type: "tokens", user_ids: [state.userId] };
  state.preferenceRows = [];
  state.preferenceError = null;
  state.campaignUpdates = [];
  state.historyInsertInputs = [];
  state.historyInsertError = null;
  state.reservationError = null;
  state.reservationReason = "reserved";
  state.reservationCalls = [];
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

  it("requires both opt-ins and reserves the per-user cap for store-drop campaigns", async () => {
    state.campaign.category = "store";
    state.preferenceRows = [{
      id: state.userId,
      notif_promos: true,
      notif_drops: false,
      notif_minimal_mode: false,
    }];

    const optedOut = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });
    expect(optedOut.status).toBe(200);
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
    expect(state.reservationCalls).toHaveLength(0);

    state.campaignUpdates = [];
    state.historyInsertInputs = [];
    state.preferenceRows = [{
      id: state.userId,
      notif_promos: true,
      notif_drops: true,
      notif_minimal_mode: false,
    }];
    const optedIn = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(optedIn.status).toBe(200);
    expect(state.reservationCalls).toHaveLength(1);
    expect(state.reservationCalls[0]).toMatchObject({
      name: "reserve_promo_delivery_slots",
      args: {
        p_source: "campaign_dispatch",
        p_campaign_id: state.campaign.id,
        p_require_store_drops: true,
      },
    });
    expect(state.sendFcmMessage).toHaveBeenCalledTimes(1);
  });

  it("requires both promo and drops consent for a general campaign with a store deep link", async () => {
    state.campaign.category = "general";
    state.campaign.deep_link_target = { type: "store", id: "product-123" };
    state.preferenceRows = [{
      id: state.userId,
      notif_promos: true,
      notif_drops: false,
      notif_minimal_mode: false,
    }];
    state.reservationReason = "preference_disabled";

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
    expect(state.historyInsertInputs).toHaveLength(0);
  });

  it("uses the promo reservation authority for a store deep link even when category is general", async () => {
    state.campaign.category = "general";
    state.campaign.deep_link_target = { type: "store", id: "product-123" };
    state.preferenceRows = [{
      id: state.userId,
      notif_promos: true,
      notif_drops: true,
      notif_minimal_mode: false,
    }];

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(state.reservationCalls).toHaveLength(1);
    expect(state.reservationCalls[0]).toMatchObject({
      name: "reserve_promo_delivery_slots",
      args: {
        p_event_key: "store_launch:product-123",
        p_source: "campaign_dispatch",
        p_require_store_drops: true,
      },
    });
    expect(state.historyInsertInputs[0][0]).toMatchObject({ category: "store" });
    expect(state.sendFcmMessage.mock.calls[0][0]).toMatchObject({ category: "store" });
  });

  it("rejects a topic campaign with a store deep link regardless of its supplied category", async () => {
    state.campaign.category = "general";
    state.campaign.audience = { type: "topic", topic: "all-athletes" };
    state.campaign.deep_link_target = { type: "store", id: "product-123" };

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: "promo_topic_audience_unsupported" });
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
    expect(state.reservationCalls).toHaveLength(0);
  });

  it("keeps general campaigns without a store target transactional", async () => {
    state.campaign.category = "general";
    state.campaign.deep_link_target = null;
    state.preferenceRows = [{ id: state.userId, notif_minimal_mode: false }];

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(state.reservationCalls).toHaveLength(0);
    expect(state.sendFcmMessage).toHaveBeenCalledTimes(1);
    expect(state.sendFcmMessage.mock.calls[0][0]).toMatchObject({ category: "general" });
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

  it("does not call FCM after a notification history insert fails", async () => {
    state.preferenceRows = [{ id: state.userId, notif_promos: true, notif_minimal_mode: false }];
    state.historyInsertError = { message: "history unavailable" };

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: "notification_history_insert_failed" });
    expect(state.historyInsertInputs).toHaveLength(1);
    expect(state.historyInsertInputs[0]).toHaveLength(1);
    expect(state.historyInsertInputs[0][0]).toMatchObject({
      user_id: state.userId,
      dedupe_key: `campaign:${state.campaign.id}`,
    });
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
    expect(state.campaignUpdates.at(-1)).toMatchObject({
      status: "failed",
      error: "notification_history_insert_failed",
    });
  });

  it("reserves once per recipient and writes one history row for multiple device tokens", async () => {
    state.preferenceRows = [{ id: state.userId, notif_promos: true, notif_minimal_mode: false }];
    state.tokenRows = [
      { user_id: state.userId, token: "device-token-a" },
      { user_id: state.userId, token: "device-token-b" },
    ];

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(200);
    expect(state.historyInsertInputs).toHaveLength(1);
    expect(state.historyInsertInputs[0]).toHaveLength(1);
    expect(state.sendFcmMessage).toHaveBeenCalledTimes(2);
    expect(state.sendFcmMessage.mock.calls.map((call) => call[0].notificationId)).toEqual([
      "history-0",
      "history-0",
    ]);
  });

  it("does not send if the durable promo reservation is unavailable", async () => {
    state.preferenceRows = [{ id: state.userId, notif_promos: true, notif_minimal_mode: false }];
    state.reservationError = { message: "reservation unavailable" };

    const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: "promo_reservation_unavailable" });
    expect(state.historyInsertInputs).toHaveLength(0);
    expect(state.sendFcmMessage).not.toHaveBeenCalled();
  });

  it("records an uncertain provider failure without deleting the recipient token", async () => {
    state.preferenceRows = [{ id: state.userId, notif_promos: true, notif_minimal_mode: false }];
    state.tokenRows = [{ user_id: state.userId, token: "device-token" }];
    state.sendFcmMessage.mockRejectedValueOnce(new Error("provider timed out"));

    const response = await dispatch({
      request: new Request("https://ilwirsports.app/api/public/push-dispatch"),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ results: [{ sent: 0, failed: 1 }] });
    expect(state.campaignUpdates.at(-1)).toMatchObject({ status: "failed", failed_count: 1 });
    expect(
      state.from.mock.calls.filter(([table]) => table === "fcm_topic_subscriptions"),
    ).toHaveLength(0);
  });
});
