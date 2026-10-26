import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SB-14 (022 T296 = 007 T039): the RSVP "out" path must promote the next
 * waitlister through the atomic RPC `promote_next_waitlist_player`
 * (migration 20260823190500, row-locked), never through a JS
 * count-then-update. These tests drive the real `setRsvp` handler against a
 * fake admin client that records every RPC and table call.
 */

const SID = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const NEXT = "33333333-3333-4333-8333-333333333333";

const fixture = vi.hoisted(() => ({
  participant: null as null | Record<string, unknown>,
  session: { capacity: 2, title: "Sat Run" } as null | Record<string, unknown>,
  promoteResult: {
    data: null as unknown,
    error: null as null | { code?: string; message: string },
  },
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  writes: [] as Array<{
    table: string;
    op: string;
    values: unknown;
    filters: Array<[string, unknown]>;
  }>,
  reads: [] as Array<{ table: string; filters: Array<[string, unknown]> }>,
  notifications: [] as Array<Record<string, unknown>>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: (...args: unknown[]) => unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

function admin() {
  return {
    from(table: string) {
      const read = { table, filters: [] as Array<[string, unknown]> };
      const write = {
        table,
        op: "",
        values: undefined as unknown,
        filters: [] as Array<[string, unknown]>,
      };
      const query: Record<string, (...a: never[]) => unknown> & { then: unknown } = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          read.filters.push([column, value]);
          write.filters.push([column, value]);
          return query;
        },
        in: (column: string, value: unknown) => {
          read.filters.push([`in:${column}`, value]);
          return query;
        },
        order: () => query,
        limit: () => query,
        update: (values: unknown) => {
          write.op = "update";
          write.values = values;
          fixture.writes.push({ ...write, filters: [...write.filters] });
          return query;
        },
        insert: (values: unknown) => {
          fixture.writes.push({ table, op: "insert", values, filters: [] });
          return Promise.resolve({ data: null, error: null });
        },
        maybeSingle: async () => {
          fixture.reads.push({ ...read });
          if (table === "session_participants") return { data: fixture.participant, error: null };
          if (table === "sessions") return { data: fixture.session, error: null };
          return { data: null, error: null };
        },
        then(resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) {
          fixture.reads.push({ ...read });
          return Promise.resolve({ data: null, error: null, count: 0 }).then(resolve, reject);
        },
      };
      return query;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      fixture.rpcCalls.push({ name, args });
      if (name === "promote_next_waitlist_player") return fixture.promoteResult;
      if (name === "enqueue_notification") {
        fixture.notifications.push(args);
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
  };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: admin() }));

async function rsvpOut(status = "out") {
  const { setRsvp } = await import("@/lib/rsvp.functions");
  return (
    setRsvp as unknown as (
      a: unknown,
    ) => Promise<{ ok: boolean; error?: string; status?: string; promotedUserId?: string | null }>
  )({
    data: { session_id: SID, status },
    context: { userId: ME },
  });
}

beforeEach(() => {
  vi.resetModules();
  fixture.participant = {
    status: "joined",
    moderation_status: "active",
    rsvp_status: "pending",
    rsvp_eta_min: null,
  };
  fixture.session = { capacity: 2, title: "Sat Run" };
  fixture.promoteResult = { data: NEXT, error: null };
  fixture.rpcCalls = [];
  fixture.writes = [];
  fixture.reads = [];
  fixture.notifications = [];
});

describe("SB-14 setRsvp out — promotion goes through the atomic RPC", () => {
  it("calls promote_next_waitlist_player with p_session_id after vacating the seat", async () => {
    const result = await rsvpOut();
    expect(result).toEqual({ ok: true, status: "out", promotedUserId: NEXT });
    const promo = fixture.rpcCalls.filter((c) => c.name === "promote_next_waitlist_player");
    expect(promo).toEqual([{ name: "promote_next_waitlist_player", args: { p_session_id: SID } }]);
    const leftIdx = fixture.writes.findIndex(
      (w) => w.op === "update" && (w.values as { status?: string }).status === "left",
    );
    expect(leftIdx).toBeGreaterThanOrEqual(0);
  });

  it("never runs the legacy JS promotion (count, select waitlist, set joined)", async () => {
    await rsvpOut();
    const joinedWrites = fixture.writes.filter(
      (w) => w.op === "update" && (w.values as { status?: string }).status === "joined",
    );
    expect(joinedWrites).toEqual([]);
    const countReads = fixture.reads.filter(
      (r) => r.table === "session_participants" && r.filters.some(([k]) => k === "in:status"),
    );
    expect(countReads).toEqual([]);
  });

  it("notifies the player the RPC returned, with the existing dedup key and copy", async () => {
    await rsvpOut();
    expect(fixture.notifications).toHaveLength(1);
    const n = fixture.notifications[0];
    expect(n._user_id).toBe(NEXT);
    expect(n._type).toBe("waitlist_promoted");
    expect(n._dedup_key).toBe(`waitlist-promote:${SID}:${NEXT}`);
    expect(String(n._title)).toContain("you're in!");
  });

  it("empty waitlist: RPC returns null, nobody notified, ok true", async () => {
    fixture.promoteResult = { data: null, error: null };
    const result = await rsvpOut();
    expect(result).toEqual({ ok: true, status: "out", promotedUserId: null });
    expect(fixture.rpcCalls.some((c) => c.name === "promote_next_waitlist_player")).toBe(true);
    expect(fixture.notifications).toEqual([]);
  });

  it.each(["PGRST202", "42883", "42704"])(
    "tolerates a missing RPC (%s) — the leave still succeeds",
    async (code) => {
      fixture.promoteResult = { data: null, error: { code, message: "no fn" } };
      const result = await rsvpOut();
      expect(result).toEqual({ ok: true, status: "out", promotedUserId: null });
      expect(fixture.notifications).toEqual([]);
    },
  );

  it("does not promote when the caller was not holding a seat (status waitlist)", async () => {
    fixture.participant = {
      status: "waitlist",
      moderation_status: "active",
      rsvp_status: "pending",
      rsvp_eta_min: null,
    };
    const result = await rsvpOut();
    expect(result).toEqual({ ok: false, error: "NOT_JOINED" });
    expect(fixture.rpcCalls).toEqual([]);
  });

  it("'in' RSVP never touches the promotion RPC", async () => {
    const result = await rsvpOut("in");
    expect(result.ok).toBe(true);
    expect(fixture.rpcCalls.some((c) => c.name === "promote_next_waitlist_player")).toBe(false);
  });
});
