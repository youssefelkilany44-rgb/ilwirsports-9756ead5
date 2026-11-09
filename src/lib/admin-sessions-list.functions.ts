/**
 * T070 — the all-sessions list behind `/admin/sessions`.
 *
 * Phase D's admin review found that staff could reach a single session (the
 * Staff Lens chips) but had no surface that answered "what is running, where,
 * and which ones need cancelling". The chips are per-session by construction,
 * so an operator had to already know the id of the session they were worried
 * about. This is the missing index.
 *
 * Two rules carried over from the rest of the admin surface:
 *
 * 1. **Server-side authority, not nav hiding.** Both functions re-check the
 *    caller's role here. The route is also gated by `/admin`'s `beforeLoad`,
 *    but that gate decides what a page looks like, never what data a caller may
 *    read — a direct call to these functions must fail on its own.
 * 2. **Never project `qr_token`.** `sessions.qr_token` is column-revoked and a
 *    star projection fails the whole read with permission denied (the same trap
 *    `cancelStaffSession` documents). Every projection below is explicit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertStaffRole } from "@/lib/staff-guard.server";
import { sanitizeLikeValue } from "@/lib/postgrest-like";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";
import {
  PAID_SESSION_EXPOSURE_STATES,
  countDistinctPaidSessionUsers,
} from "@/lib/admin-session-paid-exposure";

/** Explicit projection: `sessions.qr_token` is revoked and must never be selected. */
const SESSION_COLUMNS =
  "id, host_id, title, status, capacity, fee_cents, currency, city, start_at, end_at, visibility, sport_id";

const LIST_LIMIT = 50;

export const SESSION_STATUSES = [
  "scheduled",
  "open",
  "full",
  "completed",
  "cancelled",
] as const;

export type SessionStatusFilter = (typeof SESSION_STATUSES)[number] | "all";

/**
 * W4: session rosters carry member names and paid status. Admin, super_admin and moderator only.
 * The denial wording is the one `isAdminDenied` recognises.
 */
const SESSION_READ_ROLES = ["admin", "super_admin", "moderator"] as const;

async function requireStaff(supabase: any, userId: string) {
  try {
    await assertStaffRole(supabase, userId, SESSION_READ_ROLES);
  } catch {
    // Deliberately the same wording `isAdminDenied` recognises, so the route's
    // error boundary renders a denial notice instead of a crash panel.
    throw new Error("Admin access required");
  }
}

const listInput = z
  .object({
    /** Free text over the session title. Trimmed; an empty string means "no filter". */
    search: z.string().max(120).optional(),
    status: z.enum([...SESSION_STATUSES, "all"]).optional(),
    city: z.string().max(80).optional(),
    /** Inclusive ISO date bounds on `start_at`. */
    from: z.string().max(40).optional(),
    to: z.string().max(40).optional(),
    limit: z.number().int().min(1).max(200).optional(),
    offset: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();

export type ListStaffSessionsInput = z.infer<typeof listInput>;

/**
 * Build the query a caller asked for. Exported because it is the part worth
 * testing without a database: which filters actually reach the query, and
 * which are silently dropped.
 *
 * A filter that is present but blank is treated as absent — an empty search box
 * must not narrow the list to titles containing "".
 */
export function applySessionFilters<T extends Record<string, any>>(
  query: T,
  input: ListStaffSessionsInput,
): T {
  let q: any = query;
  // W4: same neutralisation as the signups search: * is a wildcard, , ( ) are delimiters, % _ \ are escaped.
  const search = sanitizeLikeValue((input.search ?? "").replace(/\*/g, " "));
  if (search) q = q.ilike("title", `%${search}%`);
  if (input.status && input.status !== "all") q = q.eq("status", input.status);
  const city = input.city?.trim();
  if (city) q = q.eq("city", city);
  if (input.from) q = q.gte("start_at", input.from);
  if (input.to) q = q.lte("start_at", input.to);
  return q as T;
}

export const listStaffSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: unknown) => listInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await requireStaff(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const limit = data.limit ?? LIST_LIMIT;
    const offset = data.offset ?? 0;

    const base = () => supabaseAdmin.from("sessions").select(SESSION_COLUMNS, { count: "exact" });

    // Newest first: an operator is usually looking for what just happened or
    // what is about to.
    const { data: rows, error, count } = await applySessionFilters(base(), data)
      .order("start_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);

    // The city list drives the filter dropdown. It is read from the same table
    // the filter applies to, so it can never offer a city that returns nothing.
    const { data: cityRows, error: cityError } = await supabaseAdmin
      .from("sessions")
      .select("city")
      .not("city", "is", null)
      .limit(2000);
    if (cityError) throw new Error(cityError.message);

    const cities = [...new Set((cityRows ?? []).map((r: any) => r.city as string).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));

    return {
      rows: rows ?? [],
      total: count ?? 0,
      cities,
      limit,
      offset,
    };
  });

const rosterInput = z.object({ sessionId: z.string().uuid() }).strict();

/**
 * The roster drawer. Participants are read with the status that decides whether
 * cancelling the session would strand someone who already paid, which is the
 * one thing an operator needs before pressing cancel.
 */
export const getStaffSessionRoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rosterInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await requireStaff(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select(SESSION_COLUMNS)
      .eq("id", data.sessionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!session) throw new Error("Session not found");

    const { data: participants, error: partError } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, joined_at, attended_at")
      .eq("session_id", data.sessionId)
      .order("joined_at", { ascending: true })
      .limit(500);
    if (partError) throw new Error(partError.message);

    // Payment status belongs to participant_payments, NOT session_participants.
    // A removed or departed participant may still need a refund. Include the
    // whole session's captured-money exposure in the cancellation warning.
    // An incomplete payment read must fail, never display a false "0 paid".
    const paidRows = await fetchAllRows<{ user_id: string; status: string }>(() =>
      supabaseAdmin
        .from("participant_payments")
        .select("user_id, status")
        .eq("session_id", data.sessionId)
        .in("status", [...PAID_SESSION_EXPOSURE_STATES])
        .order("id", { ascending: true }),
    );
    if (!paidRows.complete) {
      throw new Error("Payment exposure check exceeded the exact-read ceiling.");
    }
    const paidCount = countDistinctPaidSessionUsers(paidRows.rows);

    const ids = [...new Set((participants ?? []).map((p: any) => p.user_id).filter(Boolean))];
    const { data: people } = ids.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, avatar_url")
          .in("id", ids)
      : { data: [] as any[] };
    const byId = new Map((people ?? []).map((p: any) => [p.id, p]));

    return {
      session,
      participants: (participants ?? []).map((p: any) => ({
        ...p,
        profile: byId.get(p.user_id) ?? null,
      })),
      /** Someone already paid — cancelling this session is a money event. */
      paidCount,
    };
  });
