import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  email: vi.fn(),
  user: vi.fn(),
  preferences: [] as Array<Record<string, unknown>>,
  consentReadCount: 0,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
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
      { id: "a1", notif_promos: true },
      { id: "a2", notif_promos: true },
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
  });
});
