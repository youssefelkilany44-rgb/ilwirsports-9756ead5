/**
 * Server-only admin assertion for privileged server functions.
 *
 * Roles live in `user_roles` (never on profiles), so the check is a lookup
 * with the admin client after `requireSupabaseAuth` has proven identity.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export async function assertAdmin(userId: string): Promise<void> {
  if (!userId) throw new Error("Admin access required");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error("Admin access required");
  const isAdmin = (data ?? []).some((r: { role: string }) => r.role === "admin");
  if (!isAdmin) throw new Error("Admin access required");
}
