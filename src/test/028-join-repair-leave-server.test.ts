import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  participantRead: { data: null as any, error: { message: "connection reset" } as any },
  rpcCalls: 0,
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => state.participantRead,
      };
      return query;
    },
    rpc: async () => {
      state.rpcCalls += 1;
      return { data: { updated: true }, error: null };
    },
  },
}));

import { leaveSession } from "@/lib/sessions.functions";

const SESSION = "11111111-1111-4111-8111-111111111111";
const PLAYER = "22222222-2222-4222-8222-222222222222";

function leave() {
  return (leaveSession as any)({ data: { id: SESSION }, context: { userId: PLAYER } });
}

beforeEach(() => {
  state.participantRead = { data: null, error: { message: "connection reset" } };
  state.rpcCalls = 0;
});
afterEach(() => vi.clearAllMocks());

describe("028 join repair: leave participant read truth", () => {
  it("fails closed when the participant read errors instead of reporting not found", async () => {
    await expect(leave()).rejects.toThrow(/Could not verify your session participation/);
    expect(state.rpcCalls).toBe(0);
  });

  it("does not report a missing participant row as a successful leave", async () => {
    state.participantRead = { data: null, error: null };

    await expect(leave()).resolves.toMatchObject({ ok: false, notFound: true });
    expect(state.rpcCalls).toBe(0);
  });
});
