import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  email: vi.fn(),
  user: vi.fn(),
  preferences: [] as Array<Record<string, unknown>>,
  consentReadCount: 0,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  reservationError: null as { message: string } | null,
  reservationReason: "reserved",
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ name, args });
      if (state.reservationError) return { data: null, error: state.reservationError };
      if (name === "reserve_promo_delivery_slots") {
        return {
          data: (args.p_user_ids as string[]).map((user_id) => ({
            user_id,
            allowed: state.reservationReason === "reserved",
            reason: state.reservationReason,
          })),
          error: null,
        };
      }
      return { data: null, error: null };
    },
    auth: { admin: { getUserById: (...args: unknown[]) => state.user(...args) } },
    from: (table: string) => {
      if (table === "profiles_private") {
        return {
          select: () => ({ in: async () => ({ data: state.preferences, error: null }) }),
        };
      }
      if (table === "marketing_email_consent") {
        state.consentReadCount += 1;
        return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
      }
      if (table === "notification_history") {
        return {
          upsert: () => ({
            select: async () => ({
              data: [
                { id: "h1", user_id: "a1" },
                { id: "h2", user_id: "a2" },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === "fcm_tokens") {
        return {
          select: () => ({ in: async () => ({ data: [], error: null }) }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  },
}));
vi.mock("@/lib/fcm.server", () => ({
  sendFcmMessage: vi.fn(),
  fcmConfigStatus: vi.fn(),
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: (...args: unknown[]) => state.email(...args),
}));

import { notifyUsers } from "@/lib/notify.server";

const event = {
  userIds: ["a1", "a2"],
  category: "general" as const,
  title: "New sale",
  body: "Order paid",
  url: "/admin/orders/o1",
  event: "admin_store_sale",
  dedupeKey: "admin_store_sale:o1",
};

beforeEach(() => {
  state.email.mockReset().mockResolvedValue({ sent: true });
  state.preferences = [];
  state.consentReadCount = 0;
  state.rpcCalls = [];
  state.reservationError = null;
  state.reservationReason = "reserved";
  state.user.mockReset().mockImplementation(async (uid: string) => ({
    data: { user: { email: `${uid}@ilwir.test` } },
  }));
});

describe("paid-sale admin email ownership", () => {
  it("retains the ordinary fallback for notification callers", async () => {
    const result = await notifyUsers(event);
    expect(result.history).toBe(2);
    expect(result.emailed).toBe(2);
    expect(state.email).toHaveBeenCalledTimes(2);
  });

  it("does not duplicate the caller-owned paid-sale email leg", async () => {
    const result = await notifyUsers({ ...event, suppressEmailFallback: true });
    expect(result.history).toBe(2);
    expect(result.emailed).toBe(0);
    expect(state.email).not.toHaveBeenCalled();
    expect(state.user).not.toHaveBeenCalled();
  });

  it("suppresses store-launch email for promo-opted-in users without email consent", async () => {
    state.preferences = [
      { id: "a1", notif_promos: true, notif_drops: true },
      { id: "a2", notif_promos: true, notif_drops: true },
    ];

    const result = await notifyUsers({
      userIds: ["a1", "a2"],
      category: "promos",
      title: "New store arrival",
      body: "Fresh on ILWIR Sports",
      source: "store.launch",
      dedupeKey: "store_launch:product-1",
      event: "store_launch",
      suppressEmailFallback: true,
    });

    expect(result.history).toBe(2);
    expect(result.tokens).toBe(0);
    expect(result.emailed).toBe(0);
    expect(state.user).not.toHaveBeenCalled();
    expect(state.email).not.toHaveBeenCalled();
    expect(state.consentReadCount).toBe(0);
    expect(state.rpcCalls).toContainEqual({
      name: "reserve_promo_delivery_slots",
      args: expect.objectContaining({
        p_user_ids: ["a1", "a2"],
        p_event_key: "store_launch:product-1",
        p_source: "store_launch_direct",
        p_require_store_drops: true,
      }),
    });
  });

  it("does not create history or send a store launch when drops consent is denied", async () => {
    state.preferences = [{ id: "a1", notif_promos: true, notif_drops: false }];
    state.reservationReason = "preference_disabled";

    const result = await notifyUsers({
      userIds: ["a1"],
      category: "promos",
      title: "New store arrival",
      body: "Fresh on ILWIR Sports",
      source: "store.launch",
      dedupeKey: "store_launch:product-3",
      event: "store_launch",
      suppressEmailFallback: true,
    });

    expect(result.history).toBe(0);
    expect(result.pushed).toBe(0);
    expect(result.emailed).toBe(0);
    expect(state.rpcCalls).toHaveLength(0);
    expect(state.email).not.toHaveBeenCalled();
  });

  it("fails closed before history or email when the durable promo reservation is unavailable", async () => {
    state.preferences = [{ id: "a1", notif_promos: true, notif_drops: true }];
    state.reservationError = { message: "database unavailable" };

    const result = await notifyUsers({
      userIds: ["a1"],
      category: "promos",
      title: "New store arrival",
      body: "Fresh on ILWIR Sports",
      source: "store.launch",
      dedupeKey: "store_launch:product-2",
      event: "store_launch",
    });

    expect(result.history).toBe(0);
    expect(result.pushed).toBe(0);
    expect(result.emailed).toBe(0);
    expect(result.steps).toContainEqual(expect.objectContaining({ step: "reserve_promo", ok: false }));
    expect(state.email).not.toHaveBeenCalled();
    expect(state.user).not.toHaveBeenCalled();
  });

  it("does not use transactional email fallback for a store drop with no push token", async () => {
    state.preferences = [
      { id: "a1", notif_promos: true, notif_drops: true },
      { id: "a2", notif_promos: true, notif_drops: true },
    ];

    const result = await notifyUsers({
      userIds: ["a1", "a2"],
      category: "drops",
      title: "New store drop",
      body: "Fresh on ILWIR Sports",
      dedupeKey: "store_drop:launch-1",
      event: "store_launch",
    });

    expect(result.history).toBe(2);
    expect(result.tokens).toBe(0);
    expect(result.emailed).toBe(0);
    expect(state.email).not.toHaveBeenCalled();
    expect(state.user).not.toHaveBeenCalled();
    expect(state.rpcCalls).toContainEqual({
      name: "reserve_promo_delivery_slots",
      args: expect.objectContaining({
        p_event_key: "enqueue:store_drop:launch-1",
        p_require_store_drops: true,
      }),
    });
  });
});
