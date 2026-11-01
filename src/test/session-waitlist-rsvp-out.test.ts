import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The RSVP "out" path releases and promotes through one database transition,
 * so the release trigger cannot promote a second waiter. These tests drive
 * the real `setRsvp` handler against a fake admin client and pin the returned
 * promoted user used for notification.
 */

const SID = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const NEXT = "33333333-3333-4333-8333-333333333333";

const fixture = vi.hoisted(() => ({
  participant: null as null | Record<string, unknown>,
  session: { capacity: 2, title: "Sat Run" } as null | Record<string, unknown>,
  transitionResult: {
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
      if (name === "release_session_participant_and_promote_waitlist") return fixture.transitionResult;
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
  fixture.transitionResult = {
    data: { updated: true, previous_status: "joined", status: "left", promoted_user_id: NEXT },
    error: null,
  };
  fixture.rpcCalls = [];
  fixture.writes = [];
  fixture.reads = [];
  fixture.notifications = [];
});

describe("setRsvp out — one atomic transition records the release and promotion", () => {
  it("passes the real user and self_rsvp_out action to the transition RPC", async () => {
    const result = await rsvpOut();
    expect(result).toEqual({ ok: true, status: "out", promotedUserId: NEXT });
    const transition = fixture.rpcCalls.filter((c) => c.name === "release_session_participant_and_promote_waitlist");
    expect(transition).toEqual([{
      name: "release_session_participant_and_promote_waitlist",
      args: expect.objectContaining({
        p_session_id: SID,
        p_user_id: ME,
        p_actor_id: ME,
        p_action: "self_rsvp_out",
      }),
    }]);
    expect(fixture.writes.filter((w) => w.table === "session_participants" && w.op === "update")).toEqual([]);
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

  it("empty waitlist: transition succeeds with no promotion or notification", async () => {
    fixture.transitionResult = {
      data: { updated: true, previous_status: "joined", status: "left", promoted_user_id: null },
      error: null,
    };
    const result = await rsvpOut();
    expect(result).toEqual({ ok: true, status: "out", promotedUserId: null });
    expect(fixture.rpcCalls.some((c) => c.name === "release_session_participant_and_promote_waitlist")).toBe(true);
    expect(fixture.notifications).toEqual([]);
  });

  it.each(["PGRST202", "42883", "42704"])(
    "fails closed when the atomic transition is unavailable (%s)",
    async (code) => {
      fixture.transitionResult = { data: null, error: { code, message: "no fn" } };
      await expect(rsvpOut()).rejects.toThrow("[session_release_failed]");
      expect(fixture.notifications).toEqual([]);
    },
  );

  it("surfaces a session lock conflict as retryable and does not claim success", async () => {
    fixture.transitionResult = { data: null, error: { code: "55P03", message: "SESSION_BUSY_RETRY" } };
    await expect(rsvpOut()).rejects.toThrow("[session_busy_retry]");
    expect(fixture.notifications).toEqual([]);
  });

  it("preserves the moderated RSVP denial if moderation changes after the initial read", async () => {
    fixture.transitionResult = {
      data: null,
      error: { code: "42501", message: "PARTICIPANT_MODERATED" },
    };
    await expect(rsvpOut()).resolves.toEqual({ ok: false, error: "MODERATED" });
    expect(fixture.notifications).toEqual([]);
  });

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
    expect(fixture.rpcCalls.some((c) => c.name === "release_session_participant_and_promote_waitlist")).toBe(false);
  });
});
