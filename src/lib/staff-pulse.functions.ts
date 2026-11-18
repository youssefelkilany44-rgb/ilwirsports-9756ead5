/**
 * Staff home pulse — the handful of numbers a staff member checks first.
 *
 * Rules this file exists to enforce:
 *
 *  - **The role check runs before any read.** `assertStaffRole` is awaited
 *    before the service client is even imported, so a non-staff caller never
 *    reaches a table. The reads use the service client because the caller
 *    cannot see other people's rows through RLS, and the caller's id has
 *    already been verified by `requireSupabaseAuth`.
 *  - **Sections are independent.** Each of the four sections owns its own
 *    try/catch and resolves to `{ ok: true, value }` or `{ ok: false }`. A
 *    broken analytics table must not blank the signup count.
 *  - **"Today" is a Malaysia calendar day.** MYT is UTC+8 with no DST, so the
 *    boundary is a fixed offset, not a rolling 24 hours — otherwise a signup
 *    at 00:30 MYT lands in yesterday's bucket.
 *  - **No personal identifiers.** The staff-wide error section returns counts
 *    only. Names, user ids and the incident timeline belong in /admin/errors.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertStaffRole } from "@/lib/staff-guard.server";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Malaysia has observed UTC+8 without DST since 1982. */
export const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;
/** Row reads stop here; the section reports `truncated` rather than lying. */
export const PULSE_ROW_CAP = 5_000;

/** Start of the MYT calendar day that contains `now`. */
export function mytDayStart(now: number): Date {
  const shifted = now + MYT_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - MYT_OFFSET_MS);
}

/** One section's outcome. A failure says nothing about its neighbours. */
export type PulseSection<T> = { ok: true; value: T } | { ok: false };

export type SignupPulse = { today: number; d2: number; d7: number };
export type ErrorPulse = {
  users2d: number;
  users7d: number;
  /** True if a 5,000-occurrence row cap could undercount users. */
  truncated: boolean;
};
export type VisitorPulse = {
  visitors: number;
  events: number;
  /** False when the table has no rows in the window — "not tracked", not "0 visitors". */
  tracked: boolean;
  truncated: boolean;
};
export type NeedsActionPulse = {
  pendingClubJoins: number;
  openReports: number;
  pendingPayments: number;
};

/** R202: per-event, privacy-minimal auth and join diagnostics, not user counts. */
export type AuthGatePulse = {
  confirmedBoots: number;
  unconfirmedBoots: number;
  callbackSuccess: number;
  callbackFailed: number;
  callbackTimeout: number;
  oauthErrorOccurrences: number;
  tracked: boolean;
  truncated: boolean;
};
export type JoinSpeedPulse = {
  attempts: number;
  joined: number;
  failed: number;
  measured: number;
  fast: number;
  slow: number;
  unavailable: number;
  p95Ms: number | null;
  tracked: boolean;
  truncated: boolean;
};

export const JOIN_LINK_FAST_MS = 3_000;
/** Pure helper: never confuse no samples with 100% healthy. */
export function joinSpeedSummary(rows: Array<{ name: string; props?: Record<string, unknown> | null }>): JoinSpeedPulse {
  const samples = rows.filter((r) => r.name === "join.deeplink_load");
  const durations = samples
    .map((r) => r.props?.duration_ms)
    .filter((ms): ms is number => typeof ms === "number" && Number.isFinite(ms) && ms >= 0)
    .sort((a,b) => a-b);
  const fast = samples.filter((r) => r.props?.outcome === "ready" &&
    typeof r.props?.duration_ms === "number" && r.props.duration_ms <= JOIN_LINK_FAST_MS).length;
  const unavailable = samples.filter((r) => r.props?.outcome === "timeout" ||
    r.props?.outcome === "error").length;
  return {
    attempts: rows.filter((r) => r.name === "join_attempt").length,
    joined: rows.filter((r) => r.name === "join_success").length,
    failed: rows.filter((r) => r.name === "join_failed").length,
    measured: samples.length,
    fast,
    slow: samples.length - fast,
    unavailable,
    p95Ms: durations.length ? durations[Math.ceil(durations.length * .95)-1] : null,
    tracked: samples.length > 0,
    truncated: false,
  };
}

export type StaffPulse = {
  signups: PulseSection<SignupPulse>;
  errors: PulseSection<ErrorPulse>;
  visitors: PulseSection<VisitorPulse>;
  needsAction: PulseSection<NeedsActionPulse>;
  authGate: PulseSection<AuthGatePulse>;
  joinSpeed: PulseSection<JoinSpeedPulse>;
  /** ISO instant of the MYT midnight the "today" bucket started at. */
  mytDayStart: string;
  generatedAt: string;
};

/** Runs one section; a throw or a PostgREST error becomes `{ ok: false }`. */
async function section<T>(read: () => Promise<T>): Promise<PulseSection<T>> {
  try {
    return { ok: true, value: await read() };
  } catch {
    return { ok: false };
  }
}

type QueryResult = { data: unknown; count: number | null; error: unknown };

/** The slice of the PostgREST builder this file uses. */
type PulseQuery = {
  select: (columns: string, options?: { count?: "exact"; head?: boolean }) => PulseQuery;
  eq: (column: string, value: string) => PulseQuery;
  gte: (column: string, value: string) => PulseQuery;
  order: (column: string, options?: { ascending?: boolean }) => PulseQuery;
  limit: (count: number) => PulseQuery;
} & PromiseLike<QueryResult>;

type AdminClient = {
  from: (table: string) => PulseQuery;
};

/** `count: "exact", head: true` — no rows cross the wire. */
async function countWhere(
  client: AdminClient,
  table: string,
  apply: (query: PulseQuery) => PulseQuery,
): Promise<number> {
  const { count, error } = await apply(
    client.from(table).select("id", { count: "exact", head: true }),
  );
  if (error) throw error;
  return count ?? 0;
}

export const getStaffPulse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StaffPulse> => {
    const { supabase, userId } = context;

    // Fail closed, and do it before the service client exists in this scope.
    await assertStaffRole(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const client = supabaseAdmin as unknown as AdminClient;

    const now = Date.now();
    const dayStart = mytDayStart(now);
    const d2 = new Date(now - 2 * DAY_MS).toISOString();
    const d7 = new Date(now - 7 * DAY_MS).toISOString();
    const d1 = new Date(now - DAY_MS).toISOString();

    // Share one bounded 24h event read between the two new signals.
    // Awaiting a PostgREST builder twice would issue two network requests;
    // Promise.resolve ensures one request without delaying other tiles.
    const journeyEvents = Promise.resolve(client.from("analytics_events")
      .select("name, props, created_at")
      .gte("created_at", d1).order("created_at", { ascending: false })
      .limit(PULSE_ROW_CAP));

    const [signups, errors, visitors, needsAction, authGate, joinSpeed] = await Promise.all([
      section<SignupPulse>(async () => {
        const [today, two, seven] = await Promise.all([
          countWhere(client, "profiles", (q) => q.gte("created_at", dayStart.toISOString())),
          countWhere(client, "profiles", (q) => q.gte("created_at", d2)),
          countWhere(client, "profiles", (q) => q.gte("created_at", d7)),
        ]);
        return { today, d2: two, d7: seven };
      }),

      section<ErrorPulse>(async () => {
        const { data, error } = await client
          .from("client_error_occurrences")
          .select("user_id, occurred_at")
          .gte("occurred_at", d7)
          .order("occurred_at", { ascending: false })
          .limit(PULSE_ROW_CAP);
        if (error) throw error;
        const rows = (data ?? []) as Array<{ user_id: string | null; occurred_at: string }>;
        const inTwo = new Set<string>();
        const inSeven = new Set<string>();
        for (const row of rows) {
          if (!row.user_id) continue;
          inSeven.add(row.user_id);
          if (row.occurred_at >= d2) inTwo.add(row.user_id);
        }
        return {
          users2d: inTwo.size,
          users7d: inSeven.size,
          truncated: rows.length >= PULSE_ROW_CAP,
        };
      }),

      section<VisitorPulse>(async () => {
        const { data, error } = await client
          .from("analytics_events")
          .select("user_id, session_id")
          .gte("created_at", d7)
          .limit(PULSE_ROW_CAP);
        if (error) throw error;
        const rows = (data ?? []) as Array<{ user_id: string | null; session_id: string | null }>;
        // A signed-out visitor has no user id; their anonymous session id is
        // still one visitor, so fall back to it rather than dropping the row.
        const distinct = new Set<string>();
        for (const row of rows) {
          const key = row.user_id ?? row.session_id;
          if (key) distinct.add(key);
        }
        return {
          visitors: distinct.size,
          events: rows.length,
          tracked: rows.length > 0,
          truncated: rows.length >= PULSE_ROW_CAP,
        };
      }),

      section<NeedsActionPulse>(async () => {
        const [pendingClubJoins, openReports, pendingPayments] = await Promise.all([
          countWhere(client, "club_join_requests", (q) => q.eq("status", "pending")),
          countWhere(client, "reports", (q) => q.eq("status", "open")),
          countWhere(client, "participant_payments", (q) => q.eq("status", "pending")),
        ]);
        return { pendingClubJoins, openReports, pendingPayments };
      }),
      section<AuthGatePulse>(async () => {
        const [events, incidents] = await Promise.all([
          journeyEvents,
          client.from("client_error_occurrences").select("source, occurred_at")
            .gte("occurred_at", d1).order("occurred_at", { ascending: false }).limit(PULSE_ROW_CAP),
        ]);
        if (events.error) throw events.error;
        if (incidents.error) throw incidents.error;
        const rows = (events.data ?? []) as Array<{ name: string; props?: Record<string, unknown> }>;
        const errRows = (incidents.data ?? []) as Array<{ source: string }>;
        const outcomes = rows.filter((r) => r.name === "auth.callback.result");
        const boots = rows.filter((r) => r.name === "auth.gate.result");
        return {
          confirmedBoots: boots.filter((r) => r.props?.outcome === "confirmed").length,
          unconfirmedBoots: boots.filter((r) => r.props?.outcome === "unconfirmed").length,
          callbackSuccess: outcomes.filter((r) => r.props?.outcome === "success").length,
          callbackFailed: outcomes.filter((r) => r.props?.outcome === "failed").length,
          callbackTimeout: outcomes.filter((r) => r.props?.outcome === "timeout").length,
          oauthErrorOccurrences: errRows.filter((r) => r.source === "oauth-callback").length,
          tracked: outcomes.length > 0 || boots.length > 0,
          truncated: rows.length >= PULSE_ROW_CAP || errRows.length >= PULSE_ROW_CAP,
        };
      }),
      section<JoinSpeedPulse>(async () => {
        const { data, error } = await journeyEvents;
        if (error) throw error;
        const rows = (data ?? []) as Array<{ name: string; props?: Record<string, unknown> }>;
        return { ...joinSpeedSummary(rows), truncated: rows.length >= PULSE_ROW_CAP };
      }),
    ]);

    return {
      signups,
      errors,
      visitors,
      needsAction,
      authGate,
      joinSpeed,
      mytDayStart: dayStart.toISOString(),
      generatedAt: new Date(now).toISOString(),
    };
  });
