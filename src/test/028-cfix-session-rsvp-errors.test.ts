import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  leaveError: null as null | { code: string; message: string },
  updates: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as string[],
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from(table: string) {
    let update: Record<string, unknown> | null = null;
    const q: any = {
      select: () => q, eq: () => q,
      update: (value: Record<string, unknown>) => { update = value; h.updates.push(value); return q; },
      insert: async () => ({ error: null }),
      maybeSingle: async () => update
        ? { data: h.leaveError ? null : { id: "participant" }, error: update.status === "left" ? h.leaveError : null }
        : table === "session_participants"
        ? { data: { status: "joined", moderation_status: "active", rsvp_status: "pending" }, error: null }
        : { data: { title: "Match" }, error: null },
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
        Promise.resolve({ data: null, error: update?.status === "left" ? h.leaveError : null }).then(resolve, reject),
    };
    return q;
  },
  rpc: async (name: string) => { h.rpcCalls.push(name); return { data: null, error: null }; },
} }));

const input = { data: { session_id: "11111111-1111-4111-8111-111111111111", status: "out" },
  context: { userId: "22222222-2222-4222-8222-222222222222" } };

beforeEach(() => { h.leaveError = null; h.updates = []; h.rpcCalls = []; });

describe("RSVP seat release errors", () => {
  it.each(["55P03", "08006"])("never reports success or promotes after leave error %s", async (code) => {
    h.leaveError = { code, message: "private database detail" };
    const { setRsvp } = await import("@/lib/rsvp.functions");
    await expect((setRsvp as unknown as (v: unknown) => Promise<unknown>)(input)).rejects.toThrow(/retry|could not/i);
    expect(h.rpcCalls).not.toContain("promote_next_waitlist_player");
    expect(h.updates).toHaveLength(1);
    expect(h.updates[0]).toMatchObject({ rsvp_status: "out", status: "left" });
  });

  it("promotes after the combined RSVP/leave write succeeds", async () => {
    const { setRsvp } = await import("@/lib/rsvp.functions");
    await expect((setRsvp as unknown as (v: unknown) => Promise<unknown>)(input)).resolves.toMatchObject({ ok: true });
    expect(h.updates).toHaveLength(1);
    expect(h.updates[0]).toMatchObject({ rsvp_status: "out", status: "left" });
    expect(h.rpcCalls).toContain("promote_next_waitlist_player");
  });
});
