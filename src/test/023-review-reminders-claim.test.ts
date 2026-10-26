import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Spec 023 — the runner's claim guard, which the planner's dedupe filter cannot reach.
 *
 * reminders.server.ts delivers in three steps and only advances when step 1 recorded a
 * NEW claim: notifyUsers writes the notification_history row and sends the push. The
 * planner already drops reminders whose dedupe key is on record, so the only way to see
 * the guard work is a claim that returns history: 0 for a reason the planner cannot know:
 * the recipient's own notification preferences suppressed the category.
 *
 * Pinned here because the hook suite's notifyUsers fake always records the claim, so
 * removing `if (claim.history < 1) return;` from the runner left every test green
 * (negative control NC14). Without the guard, a preference-suppressed player would get a
 * bell row and an email for a reminder the push path deliberately dropped.
 */
const db = vi.hoisted(() => {
  const state = {
    sessions: [] as Array<Record<string, any>>,
    participants: [] as Array<Record<string, any>>,
    reviews: [] as Array<Record<string, any>>,
    profiles: [] as Array<Record<string, any>>,
    history: [] as Array<Record<string, any>>,
    notifyCalls: [] as Array<Record<string, any>>,
    emailCalls: [] as Array<Record<string, any>>,
    rpcCalls: [] as Array<{ name: string; args: Record<string, any> }>,
  };

  const rowsOf = (table: string): Array<Record<string, any>> => {
    switch (table) {
      case "sessions":
        return state.sessions;
      case "session_participants":
        return state.participants;
      case "session_reviews":
        return state.reviews;
      case "profiles_private":
        return state.profiles;
      case "notification_history":
        return state.history;
      default:
        return [];
    }
  };

  const fromTable = (table: string) => {
    const filters: Array<(row: Record<string, any>) => boolean> = [];
    let orderBy: { column: string; ascending: boolean } | null = null;
    let rowLimit: number | null = null;
    const run = () => {
      let out = rowsOf(table).filter((row) => filters.every((f) => f(row)));
      if (orderBy) {
        const { column, ascending } = orderBy;
        out = [...out].sort((a, b) => {
          const av = a[column] ?? "";
          const bv = b[column] ?? "";
          if (av === bv) return 0;
          return (av < bv ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      if (rowLimit !== null) out = out.slice(0, rowLimit);
      return out;
    };
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => {
        filters.push((r) => r[c] === v);
        return q;
      },
      neq: (c: string, v: unknown) => {
        filters.push((r) => r[c] !== v);
        return q;
      },
      in: (c: string, vs: unknown[]) => {
        filters.push((r) => vs.includes(r[c]));
        return q;
      },
      like: () => q,
      gte: (c: string, v: unknown) => {
        filters.push((r) => r[c] != null && r[c] >= (v as any));
        return q;
      },
      lte: (c: string, v: unknown) => {
        filters.push((r) => r[c] != null && r[c] <= (v as any));
        return q;
      },
      order: (c: string, opts?: { ascending?: boolean }) => {
        orderBy = { column: c, ascending: opts?.ascending !== false };
        return q;
      },
      limit: (n: number) => {
        rowLimit = n;
        return q;
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: run(), error: null }).then(resolve, reject),
    };
    return q;
  };

  return {
    state,
    client: {
      from: (table: string) => fromTable(table),
      rpc: async (name: string, args: Record<string, any>) => {
        state.rpcCalls.push({ name, args });
        return { data: null, error: null };
      },
      auth: {
        admin: {
          getUserById: async () => ({ data: { user: { email: "x@example.test" } }, error: null }),
        },
      },
    },
  };
});

const state = db.state;

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.client }));
vi.mock("@/lib/notify.server", () => ({
  // The preference path dropped this recipient: nothing was recorded and nothing was pushed.
  notifyUsers: async (args: Record<string, any>) => {
    state.notifyCalls.push(args);
    return { ok: true, attempted: (args.userIds as string[]).length, history: 0, steps: [] };
  },
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: async (args: Record<string, any>) => {
    state.emailCalls.push(args);
    return { sent: true, messageId: "m-1" };
  },
}));

import { runSessionReviewReminders } from "@/lib/session-review/reminders.server";

const MIN = 60_000;
const HOUR = 60 * MIN;
// 2026-11-07 20:00 Malaysia time.
const NOW = Date.UTC(2026, 10, 7, 12, 0);
const SESSION = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  state.sessions = [
    {
      id: SESSION,
      title: "Saturday futsal",
      host_id: "host-1",
      start_at: new Date(NOW + 6 * HOUR).toISOString(),
      end_at: new Date(NOW + 8 * HOUR).toISOString(),
      status: "scheduled",
      visibility: "public",
    },
  ];
  state.participants = [];
  state.reviews = [];
  state.profiles = [];
  state.history = [];
  state.notifyCalls = [];
  state.emailCalls = [];
  state.rpcCalls = [];
});

describe("session review reminders: the push claim gates the bell row and the email", () => {
  it("sends no bell row and no email when the claim recorded nothing", async () => {
    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    // The reminder was due and attempted, but the claim did not stick.
    expect(state.notifyCalls).toHaveLength(1);
    expect(result.planned).toBe(1);
    expect(result.delivered).toBe(0);
    expect(result.skipped).toBe(1);

    // Steps 2 and 3 must not run off a claim that was never recorded.
    expect(state.rpcCalls.filter((call) => call.name === "create_notification")).toEqual([]);
    expect(state.emailCalls).toEqual([]);
    expect(result.bell_failed).toBe(0);
    expect(result.emailed).toBe(0);
    expect(result.email_failed).toBe(0);
  });
});
