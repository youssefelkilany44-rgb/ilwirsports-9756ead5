import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  attempts: [] as Array<Record<string, unknown>>,
  tokens: [{ token: "device-token", platform: "android" }],
  tables: [] as string[],
  send: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain.middleware = () => chain;
    chain.inputValidator = () => chain;
    chain.handler = (handler: unknown) => handler;
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: vi.fn() }));
vi.mock("@/lib/fcm.server", () => ({ sendFcmMessage: state.send }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      state.tables.push(table);
      const query: Record<string, unknown> = {
        select: () => query,
        in: async () => ({ data: state.attempts, error: null }),
        eq: () => query,
        like: () => query,
        limit: async () => ({ data: state.tokens, error: null }),
        insert: () => Promise.resolve({ error: null }),
      };
      return query;
    },
  },
}));

import { retryDispatchAttempts } from "@/lib/push-diagnostics.functions";

const retry = retryDispatchAttempts as unknown as (args: {
  data: { ids: string[] };
  context: { userId: string; supabase: { rpc: () => Promise<{ data: boolean; error: null }> } };
}) => Promise<{
  retried: number;
  ok: number;
  failed: number;
  blocked: number;
  results: Array<{ id: string; ok: boolean; error?: string | null }>;
}>;

beforeEach(() => {
  state.attempts = [
    {
      id: "attempt-1",
      user_id: "00000000-0000-4000-8000-000000000101",
      token_tail: "ice-token",
      title: "New store drop",
      category: "promos",
    },
  ];
  state.tokens = [{ token: "device-token", platform: "android" }];
  state.tables = [];
  state.send.mockReset().mockResolvedValue({ ok: true });
});

describe("admin diagnostic retry promo cap boundary", () => {
  it.each(["promo", "promos", "store", "drops", "messages"])(
    "suppresses %s retries when attempt rows lack the original reservation key",
    async (category) => {
      state.attempts[0].category = category;

      const result = await retry({
        data: { ids: ["attempt-1"] },
        context: {
          userId: "00000000-0000-4000-8000-000000000102",
          supabase: { rpc: async () => ({ data: true, error: null }) },
        },
      });

      expect(result).toMatchObject({
        retried: 0,
        ok: 0,
        failed: 0,
        blocked: 1,
        results: [
          {
            id: "attempt-1",
            ok: false,
            error:
              "This legacy attempt cannot prove its original registration or provider outcome. Review and confirm a new campaign; automatic resend is blocked.",
          },
        ],
      });
      expect(state.tables).toEqual([]);
      expect(state.send).not.toHaveBeenCalled();
    },
  );

  it("rejects a malformed admin role receipt before any retry", async () => {
    state.attempts[0].category = "messages";

    await expect(
      retry({
        data: { ids: ["attempt-1"] },
        context: {
          userId: "00000000-0000-4000-8000-000000000102",
          supabase: { rpc: async () => ({ data: "true" as unknown as boolean, error: null }) },
        },
      }),
    ).rejects.toThrow("Forbidden");
    expect(state.send).not.toHaveBeenCalled();
  });
});
