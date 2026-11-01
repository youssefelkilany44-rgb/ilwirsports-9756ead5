import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  leaveError: null as null | { code: string; message: string },
  rowStatus: "joined",
  updates: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as string[],
  rpcArgs: [] as Array<Record<string, unknown>>,
  notifications: [] as Array<Record<string, unknown>>,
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
        ? { data: { status: h.rowStatus, moderation_status: "active", rsvp_status: "pending" }, error: null }
        : { data: { title: "Match" }, error: null },
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
        Promise.resolve({ data: null, error: update?.status === "left" ? h.leaveError : null }).then(resolve, reject),
    };
    return q;
  },
  rpc: async (name: string, args: Record<string, unknown>) => {
    h.rpcCalls.push(name);
    h.rpcArgs.push(args);
    if (name === "release_session_participant_and_promote_waitlist") {
      if (h.leaveError) return { data: null, error: h.leaveError };
      return { data: { updated: true, promoted_user_id: h.rowStatus === "joined" ? "33333333-3333-4333-8333-333333333333" : null }, error: null };
    }
    if (name === "enqueue_notification") h.notifications.push(args);
    return { data: null, error: null };
  },
} }));

const input = { data: { session_id: "11111111-1111-4111-8111-111111111111", status: "out" },
  context: { userId: "22222222-2222-4222-8222-222222222222" } };

beforeEach(() => { h.leaveError = null; h.rowStatus = "joined"; h.updates = []; h.rpcCalls = []; h.rpcArgs = []; h.notifications = []; });

describe("RSVP seat release errors", () => {
  it.each(["55P03", "08006"])("never reports success or promotes after leave error %s", async (code) => {
    h.leaveError = { code, message: "private database detail" };
    const { setRsvp } = await import("@/lib/rsvp.functions");
    await expect((setRsvp as unknown as (v: unknown) => Promise<unknown>)(input)).rejects.toThrow(/retry|could not/i);
    expect(h.rpcCalls).not.toContain("promote_next_waitlist_player");
    expect(h.rpcCalls).toContain("release_session_participant_and_promote_waitlist");
    expect(h.updates).toHaveLength(0);
    expect(h.notifications).toHaveLength(0);
  });

  it("notifies only the player returned by the atomic RSVP release", async () => {
    const { setRsvp } = await import("@/lib/rsvp.functions");
    await expect((setRsvp as unknown as (v: unknown) => Promise<unknown>)(input)).resolves.toMatchObject({
      ok: true, status: "out", promotedUserId: "33333333-3333-4333-8333-333333333333",
    });
    expect(h.rpcCalls.filter((name) => name === "release_session_participant_and_promote_waitlist")).toHaveLength(1);
    expect(h.rpcArgs[0]).toMatchObject({
      p_session_id: input.data.session_id,
      p_user_id: input.context.userId,
      p_actor_id: input.context.userId,
      p_action: "self_rsvp_out",
    });
    expect(h.rpcCalls).not.toContain("promote_next_waitlist_player");
    expect(h.notifications).toContainEqual(expect.objectContaining({
      _user_id: "33333333-3333-4333-8333-333333333333",
      _dedup_key: "waitlist-promote:11111111-1111-4111-8111-111111111111:33333333-3333-4333-8333-333333333333",
    }));
  });

  it("keeps QR-attended participants seated when they mark their RSVP out", async () => {
    h.rowStatus = "attended";
    const { setRsvp } = await import("@/lib/rsvp.functions");
    await expect((setRsvp as unknown as (v: unknown) => Promise<unknown>)(input)).resolves.toMatchObject({
      ok: true, status: "out", promotedUserId: null,
    });
    expect(h.rpcCalls.filter((name) => name === "release_session_participant_and_promote_waitlist")).toHaveLength(1);
    expect(h.rpcCalls).not.toContain("promote_next_waitlist_player");
    expect(h.notifications).toHaveLength(0);
  });
});
