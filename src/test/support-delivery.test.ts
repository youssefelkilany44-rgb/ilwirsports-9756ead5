import { beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchSupportDeliveries, supportQuietNow } from "@/lib/support-delivery.server";
const state = vi.hoisted(() => ({
  jobs: [] as Record<string, unknown>[],
  tokens: [{ id: "device-1", token: "test-token" }],
  prefs: {} as Record<string, unknown>,
  writes: [] as Record<string, unknown>[],
  config: true,
  prefsError: false,
  send: vi.fn(),
  email: vi.fn(),
  deleted: [] as string[],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: vi.fn(async () => ({ data: state.jobs, error: null })),
    auth: {
      admin: {
        getUserById: vi.fn(async () => ({
          data: { user: { email: "qa@example.test" } },
          error: null,
        })),
      },
    },
    from: (table: string) => {
      let patch: Record<string, unknown> | undefined;
      let deleting = false;
      const filters: Record<string, unknown> = {};
      const result = () => {
        if (patch) {
          state.writes.push({ table, ...filters, ...patch });
          return { data: { id: filters.id }, error: null };
        }
        if (deleting) {
          state.deleted.push(String(filters.id));
          return { error: null };
        }
        if (table === "profiles_private")
          return { data: state.prefs, error: state.prefsError ? { code: "503" } : null };
        if (table === "notifications")
          return {
            data: {
              title: "New support message",
              body: "Open in app",
              link: "/admin/support/thread",
            },
            error: null,
          };
        if (table === "fcm_tokens") return { data: state.tokens, error: null };
        throw new Error(`Unexpected table ${table}`);
      };
      const builder = {
        select: () => builder,
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return builder;
        },
        gt: () => builder,
        update: (value: Record<string, unknown>) => {
          patch = value;
          return builder;
        },
        delete: () => {
          deleting = true;
          return builder;
        },
        single: async () => result(),
        maybeSingle: async () => result(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
      };
      return builder;
    },
  },
}));
vi.mock("@/lib/fcm.server", () => ({
  fcmConfigStatus: () => ({ serviceAccount: state.config, projectId: state.config }),
  sendFcmMessage: (...args: unknown[]) => state.send(...args),
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: (...args: unknown[]) => state.email(...args),
}));
const job = (channel = "push") => ({
  id: `job-${channel}`,
  user_id: "staff",
  notification_id: "inbox-id",
  history_id: "history-id",
  channel,
  lease_id: "lease",
  attempts: 1,
  accepted_token_ids: [],
});
beforeEach(() => {
  state.jobs = [job()];
  state.prefs = {};
  state.tokens = [{ id: "device-1", token: "test-token" }];
  state.writes = [];
  state.deleted = [];
  state.config = true;
  state.prefsError = false;
  state.send.mockReset().mockResolvedValue({ ok: true, status: 200 });
  state.email.mockReset().mockResolvedValue({ sent: true, messageId: "provider-id" });
});
describe("support durable external delivery", () => {
  it("uses canonical tracking id and independently sends internal email with a stable key", async () => {
    state.jobs.push(job("email"));
    expect(await dispatchSupportDeliveries()).toBe(2);
    expect(state.send).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: "history-id",
        category: "messages",
        url: "https://ilwirsports.app/admin/support/thread",
      }),
    );
    expect(state.email).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: "support:job-email" }),
    );
    expect(state.writes.filter((w) => w.status === "accepted")).toHaveLength(2);
  });
  it("email failure retries only that leg after push succeeds", async () => {
    state.jobs.push(job("email"));
    state.email.mockResolvedValue({ sent: false, reason: "send_failed" });
    expect(await dispatchSupportDeliveries()).toBe(1);
    expect(state.writes).toContainEqual(
      expect.objectContaining({
        id: "job-email",
        status: "queued",
        last_error: "support_email_send_failed",
      }),
    );
  });
  it("FCM configuration absence does not prevent email", async () => {
    state.config = false;
    state.jobs.push(job("email"));
    expect(await dispatchSupportDeliveries()).toBe(1);
    expect(state.send).not.toHaveBeenCalled();
    expect(state.email).toHaveBeenCalledOnce();
  });
  it("keeps inbox and suppresses muted external delivery", async () => {
    state.prefs = { notif_messages: false };
    expect(await dispatchSupportDeliveries()).toBe(0);
    expect(state.send).not.toHaveBeenCalled();
    expect(state.writes).toContainEqual(
      expect.objectContaining({ status: "suppressed", last_error: "recipient_preference" }),
    );
  });
  it("preferences read failure fails closed instead of sending", async () => {
    state.prefsError = true;
    await dispatchSupportDeliveries();
    expect(state.send).not.toHaveBeenCalled();
    expect(state.writes.at(-1)?.status).toBe("queued");
  });
  it("does not resend an already-accepted device on retry", async () => {
    state.jobs[0].accepted_token_ids = ["device-1"];
    expect(await dispatchSupportDeliveries()).toBe(1);
    expect(state.send).not.toHaveBeenCalled();
  });
  it("unregistered tokens are removed, not labelled accepted", async () => {
    state.send.mockResolvedValue({
      ok: false,
      status: 404,
      invalidToken: true,
      error: "UNREGISTERED",
    });
    expect(await dispatchSupportDeliveries()).toBe(0);
    expect(state.deleted).toEqual(["device-1"]);
    expect(state.writes.at(-1)).toMatchObject({
      status: "suppressed",
      last_error: "no_valid_device",
    });
  });
  it("generic INVALID_ARGUMENT remains a failed send for investigation", async () => {
    state.send.mockResolvedValue({
      ok: false,
      status: 400,
      invalidToken: true,
      error: "INVALID_ARGUMENT",
    });
    expect(await dispatchSupportDeliveries()).toBe(0);
    expect(state.deleted).toEqual([]);
    expect(state.writes.at(-1)).toMatchObject({
      status: "queued",
      last_error: "support_fcm_send_failed",
    });
  });
  it("uses KL for overnight quiet hours by default and preserves daytime delivery", () => {
    const prefs = { notif_quiet_start: "22:00:00", notif_quiet_end: "08:00:00" };
    expect(supportQuietNow(prefs, new Date("2026-09-26T15:00:00Z"))).toBe(true);
    expect(supportQuietNow(prefs, new Date("2026-09-26T04:00:00Z"))).toBe(false);
  });

  it("uses the KL default when a stored timezone is invalid", () => {
    const prefs = {
      notif_quiet_start: "22:00:00",
      notif_quiet_end: "08:00:00",
      reminder_timezone: "Invalid/Time_Zone",
    };
    expect(supportQuietNow(prefs, new Date("2026-09-26T15:00:00Z"))).toBe(true);
    expect(supportQuietNow(prefs, new Date("2026-09-26T04:00:00Z"))).toBe(false);
  });

  it("requeues both support channels during quiet hours with an invalid stored zone", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-09-26T15:00:00Z"));
      state.prefs = {
        notif_quiet_start: "22:00:00",
        notif_quiet_end: "08:00:00",
        reminder_timezone: "Invalid/Time_Zone",
      };
      state.jobs.push(job("email"));

      expect(await dispatchSupportDeliveries()).toBe(0);
      expect(state.send).not.toHaveBeenCalled();
      expect(state.email).not.toHaveBeenCalled();
      expect(state.writes.filter((write) => write.status === "queued")).toHaveLength(2);
      expect(state.writes.every((write) => write.last_error === "quiet_hours")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
