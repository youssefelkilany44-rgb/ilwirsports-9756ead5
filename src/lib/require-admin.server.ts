/**
 * Server-only admin assertion for privileged server functions.
 *
 * Roles live in `user_roles` (never on profiles), so the check is a lookup
 * with the admin client after `requireSupabaseAuth` has proven identity.
 *
 * `hasAdminAuthority` is the ONE pure role predicate for the admin superset
 * (admin + super_admin) — the same truth the Store/staff permission model
 * uses (`store-admin-permissions.ts`, `staff-lens.functions.ts`). Bearer-token
 * routes reuse it so Article authorization can never drift back to a literal
 * `role === "admin"` check that wrongly denies super_admin.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

/** Pure predicate: does this role set carry admin authority (admin superset)? */
export function hasAdminAuthority(roles: readonly string[]): boolean {
  return roles.some((role) =>
    (ADMIN_AUTHORITY_ROLES as readonly string[]).includes(role),
  );
}

export async function assertAdmin(userId: string): Promise<void> {
  if (!userId) throw new Error("Admin access required");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error("Admin access required");
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!hasAdminAuthority(roles)) throw new Error("Admin access required");
}
