import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  campaign: {
    id: "00000000-0000-4000-8000-000000000101",
    title: "Campaign title",
    body: "Campaign body",
    url: "/store",
    icon_url: null,
    image_url: null,
    audience: { type: "tokens", user_ids: ["00000000-0000-4000-8000-000000000201"] } as Record<
      string,
      unknown
    >,
    category: "promos",
    deep_link_target: null as Record<string, unknown> | null,
  },
  userId: "00000000-0000-4000-8000-000000000201",
  preferences: null as Record<string, unknown> | null,
  devices: 1,
  prepared: [] as string[],
  preparations: [] as Array<Record<string, unknown>>,
  settlements: [] as Array<Record<string, unknown>>,
  campaignUpdates: [] as Array<Record<string, unknown>>,
  reservationCalls: [] as Array<Record<string, unknown>>,
  rpcFailure: null as string | null,
  reservationError: false,
  reservationReason: "reserved",
  dueCampaignId: null as string | null,
  dueCampaignLimit: null as number | null,
  support: vi.fn(),
  store: vi.fn(),
  send: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@/lib/cron-auth.server", () => ({ requireCronAuth: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/support-delivery.server", () => ({ dispatchSupportDeliveries: state.support }));
vi.mock("@/lib/store-paid-delivery.server", () => ({ dispatchStorePaidDeliveries: state.store }));
vi.mock("@/lib/error-reporter.server", () => ({
  reportServerError: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/fcm.server", () => ({
  fcmConfigStatus: () => ({ serviceAccount: true, projectId: true }),
  sendFcmMessage: state.send,
}));
vi.mock("@/lib/campaigns.functions", async () => {
  const { z } = await import("zod");
  return {
    AudienceSchema: z.object({
      type: z.enum(["tokens", "topic"]),
      user_ids: z.array(z.string()).optional(),
      topic: z.string().optional(),
    }),
  };
});
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: state.from, rpc },
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function members() {
  return Array.from({ length: state.devices }, (_, i) => ({
    id: id(1000 + i),
    registration_id: id(300 + i),
    registration_version: id(400),
    user_id: state.userId,
    platform: "web",
    preferences: state.preferences,
    registration_current: true,
  }));
}
async function rpc(name: string, args: Record<string, unknown>) {
  if (state.rpcFailure === name)
    return { data: null, error: { message: "fixture_database_unavailable" } };
  let data: unknown;
  switch (name) {
    case "reconcile_expired_push_deliveries":
      data = { campaigns: 0, uncertain: 0, skipped: 0, complete: true };
      break;
    case "prepare_push_campaign_snapshot":
      data = {
        state: "ready",
        campaign: state.campaign,
        devices: state.devices,
        recipients: 1,
        prepared: false,
        preparation_token: id(500),
      };
      break;
    case "read_push_campaign_snapshot_page":
      data = { items: members(), total: state.devices, complete: true };
      break;
    case "reserve_promo_delivery_slots": {
      state.reservationCalls.push(args);
      if (state.reservationError)
        return { data: null, error: { message: "promo_reservation_unavailable" } };
      data = (args.p_user_ids as string[]).map((user_id) => ({
        user_id,
        allowed: state.reservationReason === "reserved",
        reason: state.reservationReason,
      }));
      break;
    }
    case "prepare_push_campaign_recipients":
      state.preparations.push(args);
      state.prepared = args.p_registration_ids as string[];
      data = { prepared: true, replayed: false };
      break;
    case "claim_push_delivery_batch":
      data = members()
        .filter((m) => state.prepared.includes(m.registration_id))
        .map((m) => ({
          ...m,
          campaign_id: state.campaign.id,
          notification_id: id(600),
          claim_token: id(700),
          token: `fixture-${m.registration_id}`,
        }));
      break;
    case "start_push_delivery":
      data = true;
      break;
    case "settle_push_delivery":
      state.settlements.push(args);
      data = { settled: true, replayed: false, registration_removed: false };
      break;
    case "finish_push_campaign": {
      const uncertain = state.settlements.filter((s) => s.p_outcome === "unknown").length;
      data = {
        id: state.campaign.id,
        state: uncertain ? "failed" : "sent",
        provider_accepted: state.settlements.filter((s) => s.p_outcome === "accepted").length,
        failed: state.settlements.filter((s) => s.p_outcome === "rejected").length,
        uncertain,
        received: 0,
        displayed: 0,
        opened: 0,
        clicked: 0,
        skipped: state.devices - state.prepared.length,
        pending: 0,
        audience_complete: true,
        metrics_version: 2,
      };
      break;
    }
    default:
      throw new Error(`Unexpected RPC ${name}`);
  }
  return { data, error: null };
}

import { Route } from "@/routes/api.public.push-dispatch";
const dispatch = (
  Route as unknown as {
    server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } };
  }
).server.handlers.POST;
const request = (suffix = "") =>
  dispatch({ request: new Request(`https://ilwirsports.app/api/public/push-dispatch${suffix}`) });
const optIn = () => {
  state.preferences = { notif_promos: true, notif_drops: true, notif_minimal_mode: false };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-25T15:30:00Z"));
  vi.stubEnv("ILWIR_PUSH_RECEIPTS_V2_ENABLED", "1");
  vi.stubEnv("PUSH_TRACK_SECRET", "fixture-only-capability-secret");
  state.campaign.category = "promos";
  state.campaign.deep_link_target = null;
  state.campaign.audience = { type: "tokens", user_ids: [state.userId] };
  state.preferences = null;
  state.devices = 1;
  state.prepared = [];
  state.preparations = [];
  state.settlements = [];
  state.campaignUpdates = [];
  state.reservationCalls = [];
  state.rpcFailure = null;
  state.reservationError = false;
  state.reservationReason = "reserved";
  state.dueCampaignId = null;
  state.dueCampaignLimit = null;
  state.support.mockReset().mockResolvedValue(0);
  state.store.mockReset().mockResolvedValue(0);
  state.send.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    outcome: "accepted",
    messageId: "projects/fixture/messages/one",
  });
  state.from.mockReset().mockImplementation((table: string) => {
    if (table !== "push_campaigns") throw new Error(`Unexpected direct table ${table}`);
    let updating = false;
    const query: Record<string, unknown> = {};
    for (const method of ["select", "in", "or", "order"]) query[method] = () => query;
    query.eq = (column: string, value: string) => {
      if (column === "id" && !updating) state.dueCampaignId = value;
      return query;
    };
    query.limit = async (limit: number) => {
      state.dueCampaignLimit = limit;
      return { data: [state.campaign], error: null };
    };
    query.update = (value: Record<string, unknown>) => {
      updating = true;
      state.campaignUpdates.push(value);
      return query;
    };
    query.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null }).then(resolve);
    return query;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("push campaign preference enforcement through canonical v2 worker", () => {
  it("limits an immediate dispatch ping to its named campaign and leaves transactional outboxes alone", async () => {
    optIn();
    const response = await request(`?campaign_id=${state.campaign.id}`);
    expect(response.status).toBe(200);
    expect(state.dueCampaignId).toBe(state.campaign.id);
    expect(state.dueCampaignLimit).toBe(1);
    expect(state.send).toHaveBeenCalledOnce();
    expect(state.support).not.toHaveBeenCalled();
    expect(state.store).not.toHaveBeenCalled();
  });
  it("rejects malformed campaign IDs before any read or provider operation", async () => {
    expect((await request("?campaign_id=not-a-uuid")).status).toBe(400);
    expect(state.from).not.toHaveBeenCalled();
    expect(state.send).not.toHaveBeenCalled();
  });
  it("records a skip instead of sending during the recipient's MYT quiet hours", async () => {
    optIn();
    state.preferences = {
      ...state.preferences,
      notif_quiet_start: "22:00:00",
      notif_quiet_end: "07:00:00",
      reminder_timezone: "Asia/Kuala_Lumpur",
    };
    const response = await request();
    expect(await response.json()).toMatchObject({
      results: [{ provider_accepted: 0, received: 0, skipped: 1 }],
    });
    expect(state.preparations[0].p_registration_ids).toEqual([]);
    expect(state.send).not.toHaveBeenCalled();
  });
  it.each(["opted_out", "missing"])("does not send a promo to %s preferences", async (kind) => {
    state.preferences =
      kind === "missing" ? null : { notif_promos: false, notif_minimal_mode: false };
    expect((await request()).status).toBe(200);
    expect(state.send).not.toHaveBeenCalled();
    expect(state.reservationCalls).toEqual([]);
  });
  it("requires both opt-ins and reserves the shared cap for store-drop campaigns", async () => {
    state.campaign.category = "store";
    state.preferences = { notif_promos: true, notif_drops: false, notif_minimal_mode: false };
    await request();
    expect(state.send).not.toHaveBeenCalled();
    expect(state.reservationCalls).toEqual([]);
    optIn();
    await request();
    expect(state.reservationCalls).toEqual([
      expect.objectContaining({
        p_source: "campaign_dispatch",
        p_campaign_id: state.campaign.id,
        p_require_store_drops: true,
      }),
    ]);
    expect(state.send).toHaveBeenCalledOnce();
  });
  it("applies store consent to a store deep link even when its category says general", async () => {
    state.campaign.category = "general";
    state.campaign.deep_link_target = { type: "store", id: "product-123" };
    state.preferences = { notif_promos: true, notif_drops: false, notif_minimal_mode: false };
    await request();
    expect(state.send).not.toHaveBeenCalled();
    expect(state.preparations[0].p_registration_ids).toEqual([]);
  });
  it("shares the logical store-launch event key and category with other promotional channels", async () => {
    optIn();
    state.campaign.category = "general";
    state.campaign.deep_link_target = { type: "store", id: "product-123" };
    await request();
    expect(state.reservationCalls[0]).toMatchObject({
      p_event_key: "store_launch:product-123",
      p_require_store_drops: true,
    });
    expect(state.preparations[0]).toMatchObject({
      p_category: "store",
      p_dedupe_key: "store_launch:product-123",
    });
    expect(state.send.mock.calls[0][0]).toMatchObject({ category: "store" });
  });
  it("expands owned topic membership into the same per-user consent and cap path, without provider fan-out", async () => {
    optIn();
    state.campaign.audience = { type: "topic", topic: "all-athletes" };
    state.campaign.deep_link_target = { type: "store", id: "product-123" };
    await request();
    expect(state.reservationCalls[0].p_user_ids).toEqual([state.userId]);
    expect(state.send.mock.calls[0][0]).toHaveProperty("token");
    expect(state.send.mock.calls[0][0]).not.toHaveProperty("topic");
  });
  it("keeps general campaigns without a store target outside promotional reservations", async () => {
    state.campaign.category = "general";
    state.preferences = { notif_minimal_mode: false };
    await request();
    expect(state.reservationCalls).toEqual([]);
    expect(state.send.mock.calls[0][0].category).toBe("general");
  });
  it("holds a campaign when its complete preferences snapshot cannot be read", async () => {
    state.rpcFailure = "read_push_campaign_snapshot_page";
    expect((await request()).status).toBe(503);
    expect(state.send).not.toHaveBeenCalled();
    expect(state.campaignUpdates.at(-1)).toMatchObject({
      status: "failed",
      error: "read_push_campaign_snapshot_page_unavailable",
    });
  });
  it("does not call FCM when the atomic recipient/history preparation fails", async () => {
    optIn();
    state.rpcFailure = "prepare_push_campaign_recipients";
    expect((await request()).status).toBe(503);
    expect(state.send).not.toHaveBeenCalled();
    expect(state.campaignUpdates.at(-1)).toMatchObject({
      status: "failed",
      error: "prepare_push_campaign_recipients_unavailable",
    });
  });
  it("reserves once per person and uses the same notification binding for multiple devices", async () => {
    optIn();
    state.devices = 2;
    await request();
    expect(state.reservationCalls[0].p_user_ids).toEqual([state.userId]);
    expect(state.send).toHaveBeenCalledTimes(2);
    expect(new Set(state.send.mock.calls.map(([input]) => input.notificationId)).size).toBe(1);
    expect(new Set(state.send.mock.calls.map(([input]) => input.trackingCapability)).size).toBe(2);
  });
  it("does not send when the shared promotional reservation is unavailable", async () => {
    optIn();
    state.reservationError = true;
    const response = await request();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: "promo_reservation_unavailable" });
    expect(state.preparations).toEqual([]);
    expect(state.send).not.toHaveBeenCalled();
  });
  it("holds unknown provider outcomes without deleting tokens or claiming device receipt", async () => {
    optIn();
    state.send.mockRejectedValueOnce(new Error("provider timeout"));
    const response = await request();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      results: [{ state: "failed", provider_accepted: 0, received: 0, uncertain: 1 }],
    });
    expect(state.settlements[0]).toMatchObject({ p_outcome: "unknown", p_invalid_token: false });
    expect(state.send).toHaveBeenCalledOnce();
  });
  it("keeps campaign activation off until the reviewed receipt chain is enabled", async () => {
    vi.stubEnv("ILWIR_PUSH_RECEIPTS_V2_ENABLED", "0");
    optIn();
    expect((await request()).status).toBe(503);
    expect(state.from).not.toHaveBeenCalled();
    expect(state.send).not.toHaveBeenCalled();
    expect(state.support).toHaveBeenCalledOnce();
    expect(state.store).toHaveBeenCalledOnce();
  });
  it("does not submit new messages if durable expired-attempt recovery is unavailable", async () => {
    optIn();
    state.rpcFailure = "reconcile_expired_push_deliveries";
    const response = await request();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      reason: "push_recovery_unavailable",
      dispatched: 0,
    });
    expect(state.send).not.toHaveBeenCalled();
    expect(state.from).not.toHaveBeenCalled();
  });
});
