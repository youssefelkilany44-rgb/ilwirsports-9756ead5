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
