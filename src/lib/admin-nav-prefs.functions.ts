import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

// The admin shell admits every staff role, and store/moderation staff keep the pinned tabs
// they already use. The admin authority set (admin + super_admin) is added beside them.
const PIN_STAFF_ROLES: readonly string[] = [...ADMIN_AUTHORITY_ROLES, "store_manager", "moderator"];

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r: string) => PIN_STAFF_ROLES.includes(r))) {
    throw new Error("Admin access required");
  }
}

const MAX_PINS = 8;

export const getAdminNavPrefs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data } = await supabaseAdmin
      .from("admin_preview_prefs")
      .select("pinned_admin_tabs, diagnostics_collapsed")
      .eq("user_id", userId)
      .maybeSingle();
    return {
      pinned: (data?.pinned_admin_tabs ?? []) as string[],
      diagnosticsCollapsed: data?.diagnostics_collapsed ?? true,
    };
  });

export const setPinnedAdminTabs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        pinned: z.array(z.string().min(1).max(120)).max(MAX_PINS),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    // Preserve order; dedupe.
    const seen = new Set<string>();
    const ordered = data.pinned.filter((p) => {
      if (seen.has(p)) return false;
      seen.add(p);
      return true;
    });
    const { error } = await supabaseAdmin.from("admin_preview_prefs").upsert({
      user_id: userId,
      pinned_admin_tabs: ordered,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true, pinned: ordered };
  });

export const setDiagnosticsCollapsed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ collapsed: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin.from("admin_preview_prefs").upsert({
      user_id: userId,
      diagnostics_collapsed: data.collapsed,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
