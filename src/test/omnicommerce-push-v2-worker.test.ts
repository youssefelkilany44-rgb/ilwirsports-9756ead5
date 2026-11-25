// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), send: vi.fn(), reserve: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
vi.mock("@/lib/fcm.server", () => ({ sendFcmMessage: mocks.send }));
vi.mock("@/lib/promo-reservations.server", () => ({ reservePromoDeliverySlots: mocks.reserve }));
vi.mock("@/lib/campaigns.functions", async () => {
  const { z } = await import("zod");
  return {
    AudienceSchema: z.object({
      type: z.enum(["all", "tokens"]),
      user_ids: z.array(z.string()).optional(),
    }),
  };
});
import {
  dispatchPushCampaign,
  readPushAudienceSnapshot,
} from "@/lib/push-campaign-delivery.server";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const campaignId = id(1),
  user = id(2),
  notification = id(3),
  version = id(4),
  preparation = id(5),
  claimToken = id(6);
const prefs: Record<string, unknown> = {
  notif_promos: true,
  notif_drops: true,
  notif_minimal_mode: false,
  notif_quiet_start: null,
  notif_quiet_end: null,
};
const campaign = {
  id: campaignId,
  title: "Kit preview",
  body: "Fixture only",
  url: "/store",
  image_url: null,
  icon_url: null,
  category: "promos",
  deep_link_target: null,
  audience: { type: "tokens", user_ids: [user] },
};
const member = (n: number) => ({
  id: id(1000 + n),
  registration_id: id(100 + n),
  registration_version: version,
  user_id: user,
  platform: "web",
  preferences: prefs,
  registration_current: true,
});
const claim = (n: number) => ({
  id: id(1000 + n),
  campaign_id: campaignId,
  notification_id: notification,
  user_id: user,
  registration_id: id(100 + n),
  registration_version: version,
  platform: "web",
  claim_token: claimToken,
  preferences: prefs,
  token: `fixture-token-${n}` as string | null,
});
const summary = {
  id: campaignId,
  state: "sent",
  provider_accepted: 1,
  failed: 0,
  uncertain: 0,
  received: 0,
  displayed: 0,
  opened: 0,
  clicked: 0,
  skipped: 0,
  pending: 0,
  audience_complete: true,
  metrics_version: 2,
};
let responses: Record<string, unknown>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T04:00:00Z"));
  vi.stubEnv("PUSH_TRACK_SECRET", "fixture-only-push-secret");
  mocks.rpc.mockReset();
  mocks.send.mockReset();
  mocks.reserve.mockReset();
  responses = {
    prepare_push_campaign_snapshot: {
      state: "ready",
      campaign,
      devices: 1,
      recipients: 1,
      prepared: false,
      preparation_token: preparation,
    },
    read_push_campaign_snapshot_page: { items: [member(1)], total: 1, complete: true },
    prepare_push_campaign_recipients: { prepared: true, replayed: false },
    claim_push_delivery_batch: [claim(1)],
    start_push_delivery: true,
    settle_push_delivery: { settled: true, replayed: false, registration_removed: false },
    finish_push_campaign: summary,
  };
  mocks.rpc.mockImplementation(async (name: string) => {
    if (!(name in responses)) throw new Error(`Unexpected RPC ${name}`);
    return { data: responses[name], error: null };
  });
  mocks.send.mockResolvedValue({
    ok: true,
    status: 200,
    outcome: "accepted",
    messageId: "projects/fixture/messages/one",
  });
  mocks.reserve.mockResolvedValue([{ user_id: user, allowed: true, reason: "reserved" }]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
const calls = (name: string) => mocks.rpc.mock.calls.filter((c) => c[0] === name);
describe("FCM worker authority and no blind retries", () => {
  it("preserves provider acceptance separately from absent device receipts", async () => {
    expect(await dispatchPushCampaign(campaignId)).toMatchObject({
      provider_accepted: 1,
      received: 0,
      displayed: 0,
    });
    const input = mocks.send.mock.calls[0][0];
    expect(input.trackingCapability).toMatch(/^v2\./);
    expect(input.platform).toBe("web");
    expect(calls("settle_push_delivery")[0][1]).toMatchObject({
      p_outcome: "accepted",
      p_message_id: "projects/fixture/messages/one",
      p_invalid_token: false,
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it("refuses a missing page before any reservation, history preparation or send", async () => {
    responses.read_push_campaign_snapshot_page = { items: [], total: 1, complete: true };
    await expect(dispatchPushCampaign(campaignId)).rejects.toThrow("push_audience_page_incomplete");
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(calls("prepare_push_campaign_recipients")).toHaveLength(0);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("refuses a changed manifest or duplicate page instead of treating it as complete", async () => {
    const items = Array.from({ length: 500 }, (_, i) => member(i + 1));
    mocks.rpc
      .mockResolvedValueOnce({ data: { items, total: 501, complete: true }, error: null })
      .mockResolvedValueOnce({
        data: { items: [items[0]], total: 501, complete: true },
        error: null,
      });
    await expect(readPushAudienceSnapshot({ rpc: mocks.rpc }, campaignId, 501)).rejects.toThrow(
      "push_audience_page_invalid",
    );
  });
  it("reads beyond the first 500-device page and verifies the complete manifest", async () => {
    const first = Array.from({ length: 500 }, (_, i) => member(i + 1));
    mocks.rpc
      .mockResolvedValueOnce({ data: { items: first, total: 501, complete: true }, error: null })
      .mockResolvedValueOnce({
        data: { items: [member(501)], total: 501, complete: true },
        error: null,
      });
    expect(await readPushAudienceSnapshot({ rpc: mocks.rpc }, campaignId, 501)).toHaveLength(501);
    expect(mocks.rpc.mock.calls[1][1]).toMatchObject({ p_after: member(500).registration_id });
  });
  it("does not promote a partial or malformed promo reservation into consent", async () => {
    mocks.reserve.mockResolvedValue([]);
    await expect(dispatchPushCampaign(campaignId)).rejects.toThrow(
      "push_reservation_receipt_incomplete",
    );
    expect(calls("prepare_push_campaign_recipients")).toHaveLength(0);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("reserves once per person for multiple devices and preserves both bound attempts", async () => {
    responses.prepare_push_campaign_snapshot = {
      ...(responses.prepare_push_campaign_snapshot as object),
      devices: 2,
    };
    responses.read_push_campaign_snapshot_page = {
      items: [member(1), member(2)],
      total: 2,
      complete: true,
    };
    responses.claim_push_delivery_batch = [claim(1), claim(2)];
    await dispatchPushCampaign(campaignId);
    expect(mocks.reserve.mock.calls[0][0].p_user_ids).toEqual([user]);
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(calls("prepare_push_campaign_recipients")[0][1].p_registration_ids).toEqual([
      member(1).registration_id,
      member(2).registration_id,
    ]);
  });
  it.each(["registration", "consent", "quiet"])(
    "suppresses %s changes at claim time",
    async (kind) => {
      const c = claim(1);
      if (kind === "registration") c.token = null;
      if (kind === "consent") c.preferences = { ...prefs, notif_promos: false };
      if (kind === "quiet")
        c.preferences = {
          ...prefs,
          notif_quiet_start: "00:00",
          notif_quiet_end: "23:59",
          reminder_timezone: "Asia/Kuala_Lumpur",
        };
      responses.claim_push_delivery_batch = [c];
      await dispatchPushCampaign(campaignId);
      expect(mocks.send).not.toHaveBeenCalled();
      expect(calls("settle_push_delivery")[0][1].p_outcome).toBe("skipped");
    },
  );
  it("obeys the atomic final cancellation/ownership check", async () => {
    responses.start_push_delivery = false;
    await dispatchPushCampaign(campaignId);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(calls("settle_push_delivery")).toHaveLength(0);
  });
  it("does not call the provider or fabricate an outcome when a lock wait expires the start lease", async () => {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "start_push_delivery") {
        return {
          data: null,
          error: { message: "push_claim_expired_before_provider", code: "P0001" },
        };
      }
      if (!(name in responses)) throw new Error(`Unexpected RPC ${name}`);
      return { data: responses[name], error: null };
    });
    await expect(dispatchPushCampaign(campaignId)).rejects.toThrow();
    expect(calls("start_push_delivery")).toHaveLength(1);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(calls("settle_push_delivery")).toHaveLength(0);
    expect(calls("finish_push_campaign")).toHaveLength(0);
  });
  it("holds unknown provider outcome without automatic resend or cleanup", async () => {
    mocks.send.mockRejectedValue(new Error("private transport information"));
    responses.finish_push_campaign = {
      ...summary,
      state: "failed",
      provider_accepted: 0,
      uncertain: 1,
    };
    expect(await dispatchPushCampaign(campaignId)).toMatchObject({ state: "failed", uncertain: 1 });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(calls("settle_push_delivery")[0][1]).toMatchObject({
      p_outcome: "unknown",
      p_invalid_token: false,
      p_error_code: "provider_outcome_unknown",
    });
  });
  it.each([
    [404, "fcm_unregistered", true],
    [400, "fcm_invalid_argument", false],
    [503, "fcm_unavailable", false],
  ])("authorizes cleanup only for structured UNREGISTERED %s", async (status, error, remove) => {
    mocks.send.mockResolvedValue({
      ok: false,
      status,
      error,
      invalidToken: true,
      outcome: "rejected",
    });
    await dispatchPushCampaign(campaignId);
    expect(calls("settle_push_delivery")[0][1].p_invalid_token).toBe(remove);
  });
  it("does not send when snapshot or approval is busy, missing or stale", async () => {
    responses.prepare_push_campaign_snapshot = { state: "blocked", reason: "approval_stale" };
    expect(await dispatchPushCampaign(campaignId)).toEqual({
      id: campaignId,
      state: "blocked",
      reason: "approval_stale",
    });
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("fails closed on an unverified settlement instead of fabricating a completed count", async () => {
    responses.settle_push_delivery = { settled: false };
    await expect(dispatchPushCampaign(campaignId)).rejects.toThrow();
    expect(calls("finish_push_campaign")).toHaveLength(0);
  });
  it("does not repeat reservations when a prepared campaign is resumed", async () => {
    responses.prepare_push_campaign_snapshot = {
      ...(responses.prepare_push_campaign_snapshot as object),
      prepared: true,
      preparation_token: null,
    };
    await dispatchPushCampaign(campaignId);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(calls("read_push_campaign_snapshot_page")).toHaveLength(0);
  });
});
