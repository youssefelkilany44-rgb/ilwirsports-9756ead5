import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  from: vi.fn(),
  filters: vi.fn(),
  replies: new Map<string, { data: unknown; error: unknown }>(),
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
vi.mock("@/lib/fcm-registration.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fcm-registration.server")>()),
  cleanupRejectedFcmRegistration: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: state.from } }));

import {
  listUserFcmTokens,
  listPushDispatchAttempts,
  type AdminTokenRow,
  type AdminAttemptRow,
} from "@/lib/push-diagnostics.functions";

const actor = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const stamp = "2026-11-25T00:00:00Z";
const tail = "same-tail-01";
const context = { userId: actor, supabase: { rpc: async () => ({ data: true, error: null }) } };
const readTokens = listUserFcmTokens as unknown as (input: {
  context: typeof context;
}) => Promise<AdminTokenRow[]>;
const readAttempts = listPushDispatchAttempts as unknown as (input: {
  data: { limit: number; onlyFailed: boolean };
  context: typeof context;
}) => Promise<AdminAttemptRow[]>;

beforeEach(() => {
  state.from.mockReset();
  state.filters.mockClear();
  state.replies.clear();
  state.replies.set("fcm_tokens", {
    data: [actor, other].map((user_id) => ({
      id: user_id,
      user_id,
      token: `registration:${user_id}:${tail}`,
      platform: "web",
      user_agent: null,
      last_seen_at: stamp,
      created_at: stamp,
    })),
    error: null,
  });
  state.replies.set("profiles", { data: [], error: null });
  state.replies.set("push_dispatch_attempts", {
    data: [
      {
        user_id: other,
        token_tail: tail,
        ok: true,
        error: null,
        created_at: stamp,
      },
    ],
    error: null,
  });
  state.from.mockImplementation((table: string) => {
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: () => chain,
      in: (column: string, values: unknown) => {
        state.filters(table, column, values);
        return chain;
      },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(state.replies.get(table)).then(resolve, reject),
    };
    return chain;
  });
});

describe("legacy diagnostics inventory provenance", () => {
  it("does not join another account's historical success on a shared token suffix", async () => {
    const result = await readTokens({ context });
    expect(result[0]).toMatchObject({
      user_id: actor,
      last_attempt_at: null,
      last_attempt_ok: null,
    });
    expect(result[1]).toMatchObject({
      user_id: other,
      last_attempt_at: stamp,
      last_attempt_ok: true,
    });
    expect(state.filters).toHaveBeenCalledWith("push_dispatch_attempts", "user_id", [actor, other]);
  });
  it.each(["fcm_tokens", "profiles", "push_dispatch_attempts"])(
    "fails visibly when %s cannot be read",
    async (table) => {
      state.replies.set(table, { data: null, error: { message: "private database detail" } });
      await expect(readTokens({ context })).rejects.toThrow(/could not be loaded/);
    },
  );
  it("does not turn an unavailable legacy log into an empty success", async () => {
    state.replies.set("push_dispatch_attempts", {
      data: null,
      error: { message: "private database detail" },
    });
    await expect(
      readAttempts({ data: { limit: 100, onlyFailed: false }, context }),
    ).rejects.toThrow("Historical provider attempts could not be loaded.");
  });
  it("preserves a verified empty registration inventory without unrelated reads", async () => {
    state.replies.set("fcm_tokens", { data: [], error: null });
    expect(await readTokens({ context })).toEqual([]);
    expect(state.from).toHaveBeenCalledExactlyOnceWith("fcm_tokens");
  });
});
