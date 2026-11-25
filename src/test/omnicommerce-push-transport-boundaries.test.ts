import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  send: vi.fn(),
  rows: [] as unknown,
  readError: null as { message: string } | null,
  errors: [] as unknown[],
  filters: [] as Array<[string, unknown]>,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (handler: unknown) => handler,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: state.from, rpc: state.rpc },
}));
vi.mock("@/lib/fcm.server", () => ({
  sendFcmMessage: state.send,
  fcmConfigStatus: () => ({ serviceAccount: true, projectId: "fixture" }),
}));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: vi.fn() }));

import { parseFcmRegistrations } from "@/lib/fcm-registration.server";
import { PushCampaignMetricSchema } from "@/lib/push-metrics";
import { probeFcmTokens } from "@/lib/push-diagnostics.functions";
import { enqueueNotification } from "@/lib/notify.server";

const actor = "00000000-0000-4000-8000-000000000001";
const registration = {
  id: "00000000-0000-4000-8000-000000000002",
  user_id: actor,
  registration_version: "00000000-0000-4000-8000-000000000003",
  token: "sensitive-fixture-device-token",
  platform: "web",
};
const notification = "00000000-0000-4000-8000-000000000004";
const context = {
  userId: actor,
  supabase: { rpc: async () => ({ data: true, error: null }) },
};
const probe = probeFcmTokens as unknown as (input: {
  data: { ids: string[] };
  context: typeof context;
}) => Promise<{ probed: number; ok: number; failed: number }>;
const enqueue = () =>
  enqueueNotification({
    userId: actor,
    category: "host_op",
    type: "session_joined",
    title: "Fixture notification",
    body: "No external provider",
  });

beforeEach(() => {
  state.from.mockReset();
  state.rpc.mockReset().mockResolvedValue({
    data: { sent: true, notification_id: notification },
    error: null,
  });
  state.send.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    outcome: "accepted",
    messageId: "projects/fixture/messages/accepted",
  });
  state.rows = [registration];
  state.readError = null;
  state.errors = [];
  state.filters = [];
  state.from.mockImplementation((table: string) => {
    if (table === "fcm_tokens") {
      const query = {
        select: () => query,
        in: (field: string, value: unknown) => {
          state.filters.push([field, value]);
          return query;
        },
        eq: (field: string, value: unknown) => {
          state.filters.push([field, value]);
          return query;
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve({ data: state.rows, error: state.readError }).then(resolve, reject),
      };
      return query;
    }
    if (table === "client_errors" || table === "push_dispatch_attempts")
      return {
        insert: async (value: unknown) => {
          if (table === "client_errors") state.errors.push(value);
          return { data: null, error: null };
        },
      };
    throw new Error("Unexpected table: " + table);
  });
});

describe("candidate registration transport boundary", () => {
  it("retains exact valid registrations and a genuinely empty inventory", () => {
    expect(parseFcmRegistrations([registration, { ...registration, platform: null }])).toEqual([
      registration,
      { ...registration, platform: null },
    ]);
    expect(parseFcmRegistrations([])).toEqual([]);
  });

  it.each(
    [
      null,
      {},
      [null],
      [{ ...registration, id: "invalid" }],
      [{ ...registration, user_id: "invalid" }],
      [{ ...registration, registration_version: undefined }],
      [{ ...registration, registration_version: "invalid" }],
      [{ ...registration, token: "" }],
      [{ ...registration, token: "  " }],
      [{ ...registration, platform: 7 }],
      [registration, { ...registration, token: null }],
    ].map((rows) => ({ rows })),
  )("refuses malformed inventory without exposing device values", ({ rows }) => {
    expect(() => parseFcmRegistrations(rows)).toThrow("fcm_registration_data_unavailable");
    try {
      parseFcmRegistrations(rows);
    } catch (error) {
      expect(String(error)).not.toContain(registration.token);
    }
  });

  it("the actual self probe sends only after parsing the selected registration", async () => {
    expect(await probe({ data: { ids: [registration.id] }, context })).toEqual({
      probed: 1,
      ok: 1,
      failed: 0,
      results: [{ id: registration.id, ok: true, error: null }],
    });
    expect(state.filters).toContainEqual(["user_id", actor]);
    expect(state.filters).toContainEqual(["id", [registration.id]]);
    expect(state.send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ token: registration.token, platform: "web" }),
    );
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it.each([null, [{ ...registration, registration_version: undefined }]].map((rows) => ({ rows })))(
    "the actual self probe never sends from unverified registration data",
    async ({ rows }) => {
      state.rows = rows;
      await expect(probe({ data: { ids: [registration.id] }, context })).rejects.toThrow(
        "fcm_registration_data_unavailable",
      );
      expect(state.send).not.toHaveBeenCalled();
    },
  );

  it("a missing registration column remains an unavailable query, not zero devices", async () => {
    state.rows = null;
    state.readError = { message: "private database detail" };
    await expect(probe({ data: { ids: [registration.id] }, context })).rejects.toThrow(
      "Registered devices could not be loaded.",
    );
    expect(state.send).not.toHaveBeenCalled();
  });

  it("the actual enqueue path preserves its in-app receipt and refuses a malformed device", async () => {
    state.rows = [registration, { ...registration, registration_version: undefined }];
    expect(await enqueue()).toEqual({ sent: true, notificationId: notification });
    expect(state.send).not.toHaveBeenCalled();
    expect(state.errors).toHaveLength(1);
    expect(JSON.stringify(state.errors)).toContain("fcm_registration_data_unavailable");
    expect(JSON.stringify(state.errors)).not.toContain(registration.token);
  });

  it("the actual enqueue path retains one provider call for a validated registration", async () => {
    expect(await enqueue()).toEqual({ sent: true, notificationId: notification });
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.filters).toContainEqual(["user_id", actor]);
    expect(state.errors).toEqual([]);
  });
});

describe("push report JSON serialization boundary", () => {
  for (const field of ["deep_link_target", "audience"] as const) {
    it(field + " preserves nested legacy JSON and explicit null", () => {
      const schema = PushCampaignMetricSchema.shape[field];
      for (const value of [
        null,
        "legacy",
        { type: "tokens", users: [actor], options: { enabled: true, revision: 2 }, extra: null },
      ]) {
        const parsed = schema.parse(value);
        expect(parsed).toEqual(value);
        expect(JSON.parse(JSON.stringify(parsed))).toEqual(value);
      }
    });

    it(field + " refuses values that cannot cross JSON without loss", () => {
      const schema = PushCampaignMetricSchema.shape[field];
      for (const value of [
        undefined,
        NaN,
        Infinity,
        new Date(),
        () => null,
        1n,
        { nested: undefined },
        [undefined],
        { nested: { value: Infinity } },
      ])
        expect(schema.safeParse(value).success).toBe(false);
    });
  }
});
