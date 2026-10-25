/**
 * 022 / Phase C / W4 — rescheduleFlexMatch, behaviour.
 *
 * The reschedule ledger had four holes:
 *  - the ledger row was written by writeAdminAudit, which swallows insert errors, so a move could land
 *    with no row and never count against the cap;
 *  - writeAdminAudit wrote resource_type "flex_matches" while the reader filtered "flex_match", so the
 *    ledger never saw any row and the cap and the pending proposal were never found;
 *  - the reader took the newest 25 rows, so proposal spam could push the applied rows out of the window;
 *  - the schedule update had no compare-and-set, so two agreements could both apply.
 *
 * Fix (W4): the applied count is an unbounded count of applied rows; the ledger row is a checked insert and
 * a failed insert restores the previous time; the update is compare-and-set on status and scheduled_at.
 * Approach chosen: no jsonb column exists on flex_matches and a migration is out of scope, so the cap is
 * counted from successfully written ledger rows.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const db: Record<string, any[]> = {};
  let seq = 0;
  const flags = { failAuditInsert: false, beforeUpdate: null as null | (() => void) };

  function builder(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let op: "select" | "update" | "insert" = "select";
    let patch: any = null;
    let inserts: any[] = [];
    let head = false;
    let newestFirst = false;
    let limitN: number | null = null;
    const matched = () => (db[table] ?? []).filter((row) => filters.every((f) => f(row)));

    const exec = async (): Promise<{ data: any; error: any; count?: number }> => {
      if (op === "insert") {
        if (table === "admin_audit_log" && flags.failAuditInsert) {
          return { data: null, error: { message: "audit store unavailable" } };
        }
        const rows = inserts.map((row) => ({ id: `${table}-${++seq}`, seq, ...row }));
        db[table] = [...(db[table] ?? []), ...rows];
        return { data: rows, error: null };
      }
      if (op === "update") {
        flags.beforeUpdate?.();
        flags.beforeUpdate = null;
        const rows = matched();
        rows.forEach((row) => Object.assign(row, patch));
        return { data: rows, error: null };
      }
      let rows = matched();
      if (newestFirst) rows = [...rows].sort((a, b) => b.seq - a.seq);
      if (limitN !== null) rows = rows.slice(0, limitN);
      if (head) return { data: null, error: null, count: rows.length };
      return { data: rows, error: null };
    };

    const query: any = {
      select: (_cols?: string, opts?: { head?: boolean }) => {
        if (opts?.head) head = true;
        return query;
      },
      update: (next: any) => {
        op = "update";
        patch = next;
        return query;
      },
      insert: (rows: any) => {
        op = "insert";
        inserts = Array.isArray(rows) ? rows : [rows];
        return query;
      },
      eq: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return query;
      },
      is: (column: string, value: unknown) => {
        filters.push((row) => (row[column] ?? null) === value);
        return query;
      },
      in: (column: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[column]));
        return query;
      },
      order: (column: string, opts?: { ascending?: boolean }) => {
        if (column === "created_at") newestFirst = opts?.ascending === false;
        return query;
      },
      limit: (n: number) => {
        limitN = n;
        return query;
      },
      maybeSingle: async () => {
        const res = await exec();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      then: (resolve: any, reject: any) => exec().then(resolve, reject),
    };
    return query;
  }

  return { db, flags, client: { from: (table: string) => builder(table) } };
});

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: (validator: (d: unknown) => unknown) => {
        chain.validator = validator;
        return chain;
      },
      handler:
        (handler: (args: { data: unknown; context: unknown }) => unknown) =>
        async (options: { data?: unknown; context?: unknown } = {}) => {
          const data = chain.validator ? chain.validator(options.data ?? {}) : options.data;
          return handler({ data, context: options.context ?? {} });
        },
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: vi.fn(),
  getRequestIP: vi.fn(),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.client }));
// Only "staff-1" holds a competition staff role; every other caller is refused with Forbidden.
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaffRole: vi.fn(async (_supabase: unknown, userId: string) => {
    if (userId === "staff-1") return "tournament_manager";
    throw new Error("Forbidden");
  }),
}));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn(async () => undefined) }));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
vi.mock("@/lib/hitpay-mode", () => ({
  assertHitpayReady: vi.fn(),
  hitpayExpiryDateFromNow: vi.fn(),
  hitpayPaymentRequestsUrl: vi.fn(),
  resolveHitpayMode: vi.fn(),
}));

const MATCH_ID = "33333333-3333-4333-8333-333333333333";
const SEASON_ID = "44444444-4444-4444-8444-444444444444";
const PREV = "2030-01-09T10:00:00.000Z";
const T1 = "2030-01-10T10:00:00.000Z";
const T2 = "2030-01-11T10:00:00.000Z";
const T3 = "2030-01-12T10:00:00.000Z";
const A = "user-a";
const B = "user-b";

function seed() {
  for (const key of Object.keys(state.db)) delete state.db[key];
  state.db.flex_matches = [
    {
      id: MATCH_ID,
      status: "accepted",
      season_id: SEASON_ID,
      scheduled_at: PREV,
      side_a_player_id: "pa",
      side_b_player_id: "pb",
      partner_a_id: null,
      partner_b_id: null,
      side_a: { user_id: A },
      side_b: { user_id: B },
      partner_a: null,
      partner_b: null,
    },
  ];
  state.db.league_seasons = [{ id: SEASON_ID, league_id: "league-1" }];
  state.db.admin_audit_log = [];
  state.flags.failAuditInsert = false;
  state.flags.beforeUpdate = null;
}

async function submit(userId: string, scheduledAt: string) {
  const { rescheduleFlexMatch } = await import("@/lib/flex-leagues.functions");
  return (rescheduleFlexMatch as unknown as (o: unknown) => Promise<any>)({
    data: { match_id: MATCH_ID, scheduled_at: scheduledAt },
    context: { supabase: state.client, userId },
  });
}

const match = () => state.db.flex_matches[0];
const ledger = (action: string) =>
  (state.db.admin_audit_log ?? []).filter(
    (row) => row.action === action && row.resource_id === MATCH_ID,
  );

beforeEach(() => {
  vi.clearAllMocks();
  seed();
});

describe("rescheduleFlexMatch — agreement, rollback, cap", () => {
  it("records a proposal, and the other side submitting the same time applies it with a ledger row", async () => {
    const proposed = await submit(A, T1);
    expect(proposed).toMatchObject({ applied: false, pending: true });
    expect(ledger("league.flex_match_reschedule_proposed")).toHaveLength(1);
    expect(match().scheduled_at).toBe(PREV);

    const agreed = await submit(B, T1);
    expect(agreed).toMatchObject({ applied: true, scheduled_at: T1, reschedulesUsed: 1 });
    expect(match().scheduled_at).toBe(T1);
    expect(ledger("league.flex_match_rescheduled")).toHaveLength(1);
  });

  it("undoes the move and refuses when the ledger row cannot be written", async () => {
    await submit(A, T1);
    state.flags.failAuditInsert = true;

    await expect(submit(B, T1)).rejects.toThrow("reschedule_not_recorded");
    // Negative control: the old writer swallowed the insert error, so the move stayed and was never counted.
    expect(match().scheduled_at).toBe(PREV);
    expect(ledger("league.flex_match_rescheduled")).toHaveLength(0);
  });

  it("refuses a proposal that cannot be recorded, because the other side has nothing to agree to", async () => {
    state.flags.failAuditInsert = true;
    await expect(submit(A, T1)).rejects.toThrow("reschedule_not_recorded");
    expect(match().scheduled_at).toBe(PREV);
  });

  it("caps a match at two applied moves, counting only moves whose ledger row was written", async () => {
    await submit(A, T1);
    await submit(B, T1);
    await submit(B, T2);
    await submit(A, T2);
    expect(match().scheduled_at).toBe(T2);
    expect(ledger("league.flex_match_rescheduled")).toHaveLength(2);

    await expect(submit(A, T3)).rejects.toThrow("reschedule_cap_reached");
    expect(match().scheduled_at).toBe(T2);
  });

  it("proposal spam cannot push the applied moves out of the cap window", async () => {
    await submit(A, T1);
    await submit(B, T1);
    await submit(B, T2);
    await submit(A, T2);

    // 30 newer proposal rows: a 25-row read would see none of the applied rows.
    for (let i = 0; i < 30; i += 1) {
      state.db.admin_audit_log.push({
        id: `spam-${i}`,
        seq: 10_000 + i,
        action: "league.flex_match_reschedule_proposed",
        resource_type: "flex_match",
        resource_id: MATCH_ID,
        actor_id: A,
        metadata: { reschedule_index: 99, proposed_scheduled_at: T3 },
      });
    }

    await expect(submit(A, T3)).rejects.toThrow("reschedule_cap_reached");
  });

  it("a stale agreement loses the compare-and-set: no move applies and no ledger row is written", async () => {
    await submit(A, T1);
    // Another request changes the time between this call's read and its update.
    state.flags.beforeUpdate = () => {
      match().scheduled_at = "2030-01-09T12:00:00.000Z";
    };

    await expect(submit(B, T1)).rejects.toThrow("match_changed_retry");
    expect(match().scheduled_at).toBe("2030-01-09T12:00:00.000Z");
    expect(ledger("league.flex_match_rescheduled")).toHaveLength(0);
  });
});

describe("rescheduleFlexMatch — competition staff propose, a participant agrees", () => {
  it("lets competition staff propose a new time, which moves only when a participant agrees", async () => {
    const proposed = await submit("staff-1", T2);
    expect(proposed).toMatchObject({ applied: false, pending: true });
    expect(match().scheduled_at).toBe(PREV);
    expect(ledger("league.flex_match_reschedule_proposed")).toEqual([
      expect.objectContaining({ actor_id: "staff-1" }),
    ]);

    const agreed = await submit(A, T2);
    expect(agreed).toMatchObject({ applied: true, scheduled_at: T2, reschedulesUsed: 1 });
    expect(match().scheduled_at).toBe(T2);
    expect(ledger("league.flex_match_rescheduled")).toHaveLength(1);
  });

  it("does not let staff turn a participant proposal into an agreement", async () => {
    await submit(A, T2);

    const staffProposal = await submit("staff-1", T2);

    expect(staffProposal).toMatchObject({ applied: false, pending: true });
    expect(match().scheduled_at).toBe(PREV);
    expect(ledger("league.flex_match_reschedule_proposed")).toEqual([
      expect.objectContaining({ actor_id: A }),
      expect.objectContaining({ actor_id: "staff-1" }),
    ]);

    const participantAgreement = await submit(B, T2);
    expect(participantAgreement).toMatchObject({ applied: true, scheduled_at: T2 });
    expect(match().scheduled_at).toBe(T2);
  });

  it("still refuses a signed-in user who is neither a participant nor competition staff", async () => {
    await expect(submit("stranger-1", T2)).rejects.toThrow("not_participant");
    expect(match().scheduled_at).toBe(PREV);
    expect(ledger("league.flex_match_reschedule_proposed")).toHaveLength(0);
  });
});
