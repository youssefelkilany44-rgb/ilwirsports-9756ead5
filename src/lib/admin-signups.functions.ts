/**
 * T071 (signups half) — the recent-signups list behind `/admin/signups`.
 *
 * There was no signups surface at all. `getLivePlayerPulse` folds new profiles
 * into a mixed activity feed whose rows carry a free-text `action`, so it can
 * tell you "someone signed up" but not "show me everyone who signed up and
 * whether they finished onboarding" — which is the question an operator asks
 * when activation looks low.
 *
 * Same two rules as the sessions index (T070): the staff role is re-checked
 * here rather than trusted from the route gate, and every projection is
 * explicit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertStaffRole } from "@/lib/staff-guard.server";
import { sanitizeLikeValue } from "@/lib/postgrest-like";

const PROFILE_COLUMNS = "id, display_name, username, city, created_at, onboarded, onboarded_at";

const LIST_LIMIT = 100;

/**
 * W4: member PII. Admin, super_admin and moderator only. Store and tournament roles do not see signups.
 * assertStaffRole does the role check; its own error text is replaced with the denial wording
 * `isAdminDenied` recognises, so the route boundary shows a denial notice.
 */
const SIGNUP_READ_ROLES = ["admin", "super_admin", "moderator"] as const;

async function requireStaff(supabase: any, userId: string) {
  try {
    await assertStaffRole(supabase, userId, SIGNUP_READ_ROLES);
  } catch {
    throw new Error("Admin access required");
  }
}

const listInput = z
  .object({
    search: z.string().max(120).optional(),
    /** "all" | "complete" | "pending" — whether onboarding finished. */
    onboarding: z.enum(["all", "complete", "pending"]).optional(),
    /** Look-back window in days. 0 means "no window". */
    windowDays: z.number().int().min(0).max(3650).optional(),
    limit: z.number().int().min(1).max(500).optional(),
  })
  .strict();

export type ListSignupsInput = z.infer<typeof listInput>;

/**
 * Which filters actually reach the query. Exported so the behaviour is testable
 * without a database: a blank search must not become a match on "".
 */
export function applySignupFilters<T extends Record<string, any>>(
  query: T,
  input: ListSignupsInput,
  now: number = Date.now(),
): T {
  let q: any = query;
  // W4: `*` is a PostgREST wildcard and , ( ) are clause delimiters, so they are neutralised before the term
  // reaches .or(...). % _ \ are escaped so they match literally.
  const search = sanitizeLikeValue((input.search ?? "").replace(/\*/g, " "));
  if (search) q = q.or(`display_name.ilike.%${search}%,username.ilike.%${search}%`);
  if (input.onboarding === "complete") q = q.eq("onboarded", true);
  if (input.onboarding === "pending") q = q.eq("onboarded", false);
  const days = input.windowDays ?? 0;
  if (days > 0) {
    q = q.gte("created_at", new Date(now - days * 24 * 60 * 60 * 1000).toISOString());
  }
  return q as T;
}

export const listRecentSignups = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: unknown) => listInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await requireStaff(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const limit = data.limit ?? LIST_LIMIT;

    const { data: rows, error, count } = await applySignupFilters(
      supabaseAdmin.from("profiles").select(PROFILE_COLUMNS, { count: "exact" }),
      data,
    )
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);

    const list = (rows ?? []) as any[];
    const onboarded = list.filter((r) => r.onboarded === true).length;

    return {
      rows: list,
      total: count ?? list.length,
      /** Of the rows returned — not of the whole table. Labelled that way in the UI. */
      onboardedInView: onboarded,
      pendingInView: list.length - onboarded,
      limit,
    };
  });
