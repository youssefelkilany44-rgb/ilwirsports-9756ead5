import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 026 T040 — the staff home pulse.
 *
 * The contract this file holds the implementation to:
 *   1. the staff check runs BEFORE any table read, and a non-staff caller
 *      never reaches the service client at all;
 *   2. every section is independent — one failing read leaves the other
 *      three reporting real numbers instead of blanking the whole panel;
 *   3. "today" is a Malaysia (MYT, UTC+8) calendar day, not a rolling 24 h.
 *
 * The transport below returns `{ data, error }` the way PostgREST does — it
 * never throws — so a section that forgets to check `error` will be caught
 * here rather than in production.
 */

const DAY = 86_400_000;
const NOW = new Date("2026-10-29T02:00:00.000Z"); // 10:00 MYT, 29 Oct 2026

const fixture = vi.hoisted(() => ({
  role: "admin" as string | null,
  calls: [] as string[],
  limits: [] as Array<{ table: string; head: boolean; limit: number }>,
  rows: {} as Record<string, Array<Record<string, unknown>>>,
  failing: new Set<string>(),
  identities: [] as Array<Record<string, unknown>>,
  apiCap: 1000,
  missingRpc: false,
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
vi.mock("@/lib/staff-auth-health.server", () => ({ readAuthMethodSettings: async () => ({ email: true, google: true, apple: true }) }));

/** The slice of the PostgREST builder the fixture transport has to answer. */
type FixtureQuery = {
  select: (columns: string, options?: { head?: boolean }) => FixtureQuery;
  eq: (column: string, value: unknown) => FixtureQuery;
  in: (column: string, values: string[]) => FixtureQuery;
  gte: (column: string, value: unknown) => FixtureQuery;
  order: (column: string, options?: { ascending?: boolean }) => FixtureQuery;
  limit: (count: number) => FixtureQuery;
  then: (
    resolve: (result: unknown) => unknown,
    reject: (reason: unknown) => unknown,
  ) => Promise<unknown>;
};

function adminClient() {
  return {
    rpc(fn: string) {
      fixture.calls.push("rpc:" + fn);
      return Promise.resolve({ data: fixture.missingRpc ? null : fixture.identities, count: null, error: fixture.missingRpc ? {code: "PGRST202"} : null });
    },
    from(table: string) {
      fixture.calls.push(`from:${table}`);
      const filters: Array<[string, unknown]> = [];
      let head = false;
      let maximumRows = Infinity;
      const query: FixtureQuery = {
        select: (_columns: string, options?: { head?: boolean }) => {
          head = options?.head === true;
          return query;
        },
        eq: (column: string, value: unknown) => {
          filters.push([`eq:${column}`, value]);
          return query;
        },
        in: (column: string, values: string[]) => {
          filters.push(["in:" + column, values]);
          return query;
        },
        gte: (column: string, value: unknown) => {
          filters.push([`gte:${column}`, value]);
          return query;
        },
        order: (_column: string) => query,
        limit: (count: number) => {
          maximumRows = count;
          return query;
        },
        then(resolve: (result: unknown) => unknown, reject: (reason: unknown) => unknown) {
          fixture.limits.push({ table, head, limit: maximumRows });
          if (fixture.failing.has(table)) {
            return Promise.resolve({
              data: null,
              count: null,
              error: { message: `${table} is down`, code: "PGRST500" },
            }).then(resolve, reject);
          }
          const matched = (fixture.rows[table] ?? []).filter((row) =>
            filters.every(([predicate, value]) => {
              const [operator, column] = predicate.split(":") as [string, string];
              const current = row[column];
              if (operator === "eq") return current === value;
              if (operator === "in") return Array.isArray(value) && value.includes(current);
              if (operator === "gte") return String(current) >= String(value);
              throw new Error(`Unsupported fixture filter: ${predicate}`);
            }),
          );
          return Promise.resolve({
            data: head ? null : matched.slice(0, Math.min(maximumRows, fixture.apiCap)),
            count: matched.length,
            error: null,
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: adminClient() }));

function callerClient() {
  return {
    rpc: (fn: string, args: { _role?: string }) => {
      fixture.calls.push(`rpc:${fn}`);
      return Promise.resolve({ data: fixture.role === args._role, error: null });
    },
  };
}

async function callPulse() {
  const { getStaffPulse } = await import("@/lib/staff-pulse.functions");
  // The sections are a discriminated union; these assertions narrow them one at a time.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = getStaffPulse as unknown as (input: unknown) => Promise<any>;
  return call({ context: { supabase: callerClient(), userId: "staff-1" } });
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  fixture.role = "admin";
  fixture.calls = [];
  fixture.limits = [];
  fixture.failing = new Set();
  fixture.identities = [];
  fixture.apiCap = 1000;
  fixture.missingRpc = false;
  fixture.rows = {
    profiles: [
      { id: "p1", created_at: "2026-10-28T15:59:00.000Z" }, // 23:59 MYT on the 28th
      { id: "p2", created_at: "2026-10-28T16:01:00.000Z" }, // 00:01 MYT on the 29th
      { id: "p3", created_at: "2026-10-27T10:00:00.000Z" },
      { id: "p4", created_at: "2026-10-23T10:00:00.000Z" },
    ],
    // A grouped error can be old; occurrence time is the correct live window.
    client_errors: [{ user_id: "u1", created_at: "2026-09-01T00:00:00.000Z" }],
    client_error_occurrences: [
      { user_id: "u1", occurred_at: "2026-10-29T00:00:00.000Z" },
      { user_id: "u1", occurred_at: "2026-10-28T00:00:00.000Z" },
      { user_id: "u2", occurred_at: "2026-10-28T12:00:00.000Z" },
      { user_id: null, occurred_at: "2026-10-28T12:00:00.000Z" },
      { user_id: "u3", occurred_at: "2026-10-25T12:00:00.000Z" },
    ],
    analytics_events: [
      { user_id: "u9", session_id: null, created_at: "2026-10-28T01:00:00.000Z" },
      { user_id: "u9", session_id: null, created_at: "2026-10-28T02:00:00.000Z" },
      { user_id: null, session_id: "s1", created_at: "2026-10-27T01:00:00.000Z" },
    ],
    club_join_requests: [
      { id: "j1", status: "pending" },
      { id: "j2", status: "pending" },
      { id: "j3", status: "approved" },
    ],
    reports: [
      { id: "r1", status: "open" },
      { id: "r2", status: "resolved" },
    ],
    participant_payments: [
      { id: "pay1", status: "pending" },
      { id: "pay2", status: "pending" },
      { id: "pay3", status: "pending" },
      { id: "pay4", status: "approved" },
      { id: "pay5", status: "approved" },
    ],
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("026 T040 staff pulse", () => {
  it("refuses a non-staff caller before touching a single table", async () => {
    fixture.role = null;

    await expect(callPulse()).rejects.toThrow(/forbidden/i);

    expect(fixture.calls.filter((c) => c.startsWith("from:") || c === "rpc:staff_auth_method_signin_summary")).toEqual([]);
    expect(fixture.calls[0]).toBe("rpc:has_role");
  });

  it("checks the role before any read, even for a real staff member", async () => {
    await callPulse();

    expect(fixture.calls[0]).toBe("rpc:has_role");
    const firstRead = fixture.calls.findIndex((c) => c.startsWith("from:"));
    expect(firstRead).toBeGreaterThan(0);
  });

  it("counts signups on the MYT calendar day, not a rolling 24 hours", async () => {
    const pulse = await callPulse();

    // 23:59 MYT on the 28th is yesterday; 00:01 MYT on the 29th is today.
    // The 2-day window opens at 2026-10-27T02:00Z, so it holds p1, p2 and p3.
    expect(pulse.signups).toEqual({ ok: true, value: { today: 1, d2: 3, d7: 4 } });
    expect(pulse.mytDayStart).toBe("2026-10-28T16:00:00.000Z");
  });

  it("reports distinct error users per window and never carries contact data", async () => {
    const pulse = await callPulse();

    expect(pulse.errors.ok).toBe(true);
    expect(pulse.errors.value.users2d).toBe(2);
    expect(pulse.errors.value.users7d).toBe(3);
    expect(pulse.errors.value).not.toHaveProperty("userIds");
    expect(pulse.errors.value.truncated).toBe(false);
    expect(pulse.errors.value).toMatchObject({ total2d: 4, total7d: 5, anonymous7d: 1 });
    // Staff-wide data never exports a raw user id, contact or display name.
    expect(JSON.stringify(pulse.errors)).not.toMatch(/u1|u2|u3|@|phone|email|display_name/);
  });

  it("counts a newly repeated error although its original grouped record was old", async () => {
    const pulse = await callPulse();
    expect(fixture.rows.client_errors[0].created_at).toBe("2026-09-01T00:00:00.000Z");
    expect(pulse.errors.value.users2d).toBe(2);
    expect(fixture.calls).toContain("from:client_error_occurrences");
    expect(fixture.calls).not.toContain("from:client_errors");
  });

  it("reads visitors from analytics_events and says whether tracking is live", async () => {
    const pulse = await callPulse();

    expect(pulse.visitors).toEqual({
      ok: true,
      value: { visitors: 2, events: 3, tracked: true, truncated: false },
    });

    fixture.rows.analytics_events = [];
    vi.resetModules();
    const empty = await callPulse();
    expect(empty.visitors).toEqual({
      ok: true,
      value: { visitors: 0, events: 0, tracked: false, truncated: false },
    });
  });

  it("counts what is waiting on staff", async () => {
    const pulse = await callPulse();

    expect(pulse.needsAction).toEqual({
      ok: true,
      value: { pendingClubJoins: 2, openReports: 1, pendingPayments: 3 },
    });
  });

  it("keeps the other sections when one read fails", async () => {
    fixture.failing.add("analytics_events");

    const pulse = await callPulse();

    expect(pulse.visitors).toEqual({ ok: false });
    expect(pulse.authGate).toEqual({ ok: false });
    expect(pulse.joinSpeed).toEqual({ ok: false });
    expect(pulse.signups.ok).toBe(true);
    expect(pulse.errors.ok).toBe(true);
    expect(pulse.needsAction.ok).toBe(true);
  });

  it("still resolves when every section fails, so the panel can show partial truth", async () => {
    for (const table of [
      "profiles",
      "client_error_occurrences",
      "analytics_events",
      "club_join_requests",
      "reports",
      "participant_payments",
    ]) {
      fixture.failing.add(table);
    }

    const pulse = await callPulse();

    expect(pulse.signups).toEqual({ ok: false });
    expect(pulse.errors).toEqual({ ok: false });
    expect(pulse.visitors).toEqual({ ok: false });
    expect(pulse.needsAction).toEqual({ ok: false });
    expect(pulse.authGate).toEqual({ ok: false });
    expect(pulse.joinSpeed).toEqual({ ok: false });
  });

  it("does not report healthy auth or join latency when there are no measurements", async () => {
    const pulse = await callPulse();
    expect(pulse.authGate).toMatchObject({ ok: true, value: { tracked: false, callbackSuccess: 0 } });
    expect(pulse.joinSpeed).toMatchObject({ ok: true, value: { tracked: false, measured: 0, p95Ms: null } });
  });

  it("reports anonymized callback failures and genuine ≤3s join-link sample rates", async () => {
    fixture.rows.analytics_events.push(
      { name: "auth.gate.result", props: { outcome: "confirmed" }, created_at: "2026-10-29T00:04:00Z" },
      { name: "auth.callback.result", props: { outcome: "timeout" }, created_at: "2026-10-29T00:05:00Z" },
      { name: "auth.callback.result", props: { outcome: "success" }, created_at: "2026-10-29T00:06:00Z" },
      { name: "join.deeplink_load", props: { outcome: "ready", duration_ms: 250 }, created_at: "2026-10-29T00:07:00Z" },
      { name: "join.deeplink_load", props: { outcome: "timeout", duration_ms: 3500 }, created_at: "2026-10-29T00:08:00Z" },
      { name: "join_attempt", props: {}, created_at: "2026-10-29T00:09:00Z" },
      { name: "join_failed", props: {}, created_at: "2026-10-29T00:10:00Z" },
    );
    fixture.rows.client_error_occurrences.push({
      source: "oauth-callback", user_id: null, occurred_at: "2026-10-29T00:11:00Z",
    });
    const pulse = await callPulse();
    expect(pulse.authGate).toMatchObject({ ok: true, value: {
      tracked: true, confirmedBoots: 1, callbackSuccess: 1,
      callbackTimeout: 1, oauthErrorOccurrences: 1,
    } });
    expect(pulse.joinSpeed).toMatchObject({ ok: true, value: {
      tracked: true, attempts: 1, failed: 1, measured: 2,
      fast: 1, slow: 1, unavailable: 1, p95Ms: 3500,
    } });
    expect(JSON.stringify(pulse)).not.toContain("user_id");
  });

  it("bounds every row read so one noisy table cannot stall the home tab", async () => {
    await callPulse();

    const rowReads = fixture.limits.filter((r) => !r.head);
    expect(rowReads.map((r) => r.table).sort()).toEqual([
      "analytics_events",
      "analytics_events",
      "client_error_occurrences",
      "client_error_occurrences",
    ]);
    for (const read of rowReads) {
      expect(Number.isFinite(read.limit)).toBe(true);
    }
    // Counts use head: true, so they never transfer rows.
    expect(fixture.limits.filter((r) => r.head).every((r) => r.table !== "analytics_events")).toBe(
      true,
    );
  });
});

describe("Staff health evidence and sampling", () => {
  it("reports configuration and real identity observations without promoting a redirect or cancelled OAuth", async () => {
    fixture.identities = [
      { provider: "google", recent_identities: 2, last_sign_in_at: "2026-10-29T00:08:00Z", email: "private@example.invalid" },
      { provider: "apple", recent_identities: 1, last_sign_in_at: "2026-10-29T00:09:00Z" },
      { provider: "email", recent_identities: 0, last_sign_in_at: null },
    ];
    fixture.rows.analytics_events.push(
      { name: "auth.oauth_error", props: { provider: "google", code: "access_denied" }, created_at: "2026-10-29T01:00:00Z" },
      { name: "auth.oauth_error", props: { provider: "apple", code: "no_session" }, created_at: "2026-10-29T01:01:00Z" },
      { name: "perf.tab_switch_tti", props: { ms: 200 }, created_at: "2026-10-29T01:02:00Z" },
    );
    const pulse = await callPulse();
    expect(pulse.authMethods).toMatchObject({ok:true,value:{unattributedReports:1,reportingIncomplete:false,methods:[
      {method:"email",status:"unknown"},
      {method:"google",status:"unknown",recentIdentities:2},
      {method:"apple",status:"unknown",recentIdentities:1},
    ]}});
    expect(pulse.performance).toMatchObject({ok:true,value:{samples:1,p95Ms:200,truncated:false}});
    expect(JSON.stringify(pulse)).not.toContain("private@example.invalid");
  });

  it("handles missing aggregate migration without blanking adjacent sections", async () => {
    fixture.missingRpc = true;
    const pulse = await callPulse();
    expect(pulse.authMethods.value.methods.every((row: {status:string;recentIdentities:unknown}) =>
      row.status === "unknown" && row.recentIdentities === null)).toBe(true);
    expect(pulse.errors.ok).toBe(true);
  });

  it("detects a backend cap lower than the requested limit and refuses an optimistic green signal", async () => {
    fixture.apiCap = 1;
    fixture.identities = [{provider:"google",recent_identities:1,last_sign_in_at:"2026-10-29T00:09:00Z"}];
    fixture.rows.analytics_events.push(
      {name:"auth.gate.result",props:{outcome:"confirmed"},created_at:"2026-10-29T01:00:00Z"},
      {name:"auth.gate.result",props:{outcome:"unconfirmed"},created_at:"2026-10-29T01:01:00Z"},
    );
    const pulse = await callPulse();
    expect(pulse.visitors.value.truncated).toBe(true);
    expect(pulse.errors.value.truncated).toBe(true);
    expect(pulse.authGate.value.truncated).toBe(true);
    expect(pulse.authMethods.value.methods.find((row: {method:string}) => row.method === "google").status).toBe("unknown");
  });
});
