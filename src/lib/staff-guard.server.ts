/**
 * The single server-side staff authority.
 *
 * Before Spec 015 there were two copies of this rule: `assertStaff` inside
 * `admin.functions.ts` and a mirror inside `store/product-authority.server.ts`.
 * A role check that exists twice is a role check that can drift, so both now
 * import from here.
 *
 * Why the service client: the caller's `userId` is already validated by the
 * `requireSupabaseAuth` middleware (verified bearer token), and `user_roles` is
 * locked down by RLS, so a user-scoped client cannot read its own roles.
 *
 * Fail closed: an unreadable role list throws; it never falls through to
 * "assume allowed".
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** The staff roles recognised by `is_staff()` in Postgres. */
export const STAFF_ROLES = [
  "admin",
  "super_admin",
  "moderator",
  "store_manager",
  "tournament_manager",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** The roles that may write the store catalogue. */
export const STORE_WRITE_ROLES = ["admin", "store_manager"] as const;

export class StaffAccessError extends Error {
  readonly status = 403;
  constructor(message = "Staff access required") {
    super(message);
    this.name = "StaffAccessError";
  }
}

/**
 * 021 FR-012 — the ONE per-role staff check for admin pages that call has_role via RPC.
 * It fails CLOSED and keeps the two outcomes distinct: a real RPC failure is reported as
 * "Role check failed." (an outage), while a genuine non-staff user is "Forbidden". Earlier
 * copies swallowed the RPC error and reported every outage as Forbidden.
 */
// `supabase: any` matches the two original copies exactly; the typed client's rpc overloads
// are not assignable to a narrow structural type, so a narrower annotation fails tsc.
export async function assertStaffRole(
  supabase: any,
  userId: string,
  // super_admin is listed explicitly so the check is correct before the has_role superset
  // migration (021 T009) is applied to the live database; the code must not depend on it.
  allowed: readonly StaffRole[] = ["admin", "super_admin", "moderator", "store_manager", "tournament_manager"],
): Promise<StaffRole> {
  for (const role of allowed) {
    const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    // has_role is a scalar boolean RPC. Unexpected payloads are check failures,
    // never grants or genuine denials.
    if (error || (data !== true && data !== false)) throw new Error("Role check failed.");
    if (data === true) return role;
  }
  throw new Error("Forbidden");
}

/** Read a user's roles. Throws when the read fails — never returns a guess. */
export async function getRoles(userId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: { role: string }) => row.role);
}

/**
 * Assert the user holds one of `allowed`.
 *
 * `admin` implies `super_admin` (the existing behaviour); the expansion is
 * deliberately one-way and lives here so no caller has to remember it.
 */
export async function assertStaff(
  userId: string,
  allowed: readonly string[] = STAFF_ROLES,
): Promise<string[]> {
  const roles = await getRoles(userId);
  const effectiveAllowed = new Set<string>(allowed);
  if (effectiveAllowed.has("admin")) effectiveAllowed.add("super_admin");
  if (!roles.some((role) => effectiveAllowed.has(role))) {
    throw new StaffAccessError();
  }
  return roles;
}

/** Convenience for admin-only surfaces. */
export async function assertAdmin(userId: string): Promise<string[]> {
  return assertStaff(userId, ["admin"]);
}
