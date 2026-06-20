import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Permission matrix derived from role.
 * - admin: everything true
 * - moderator: only soft-moderation actions
 * - non-staff: all false (the chip never renders anyway)
 */
export type StaffPermissions = {
  canSuspend: boolean;
  canChangeTier: boolean;
  canEditLeague: boolean;
  canRefund: boolean;
  canForceConfirm: boolean;
  canVoidMatch: boolean;
  canCloseSeason: boolean;
  canDeleteContent: boolean;
  canFeatureContent: boolean;
  canTransferOwnership: boolean;
};

export function derivePermissions(isAdmin: boolean, isModerator: boolean): StaffPermissions {
  if (isAdmin) {
    return {
      canSuspend: true,
      canChangeTier: true,
      canEditLeague: true,
      canRefund: true,
      canForceConfirm: true,
      canVoidMatch: true,
      canCloseSeason: true,
      canDeleteContent: true,
      canFeatureContent: true,
      canTransferOwnership: true,
    };
  }
  if (isModerator) {
    return {
      canSuspend: true,
      canChangeTier: false,
      canEditLeague: false,
      canRefund: false,
      canForceConfirm: true,
      canVoidMatch: false,
      canCloseSeason: false,
      canDeleteContent: true,
      canFeatureContent: false,
      canTransferOwnership: false,
    };
  }
  return {
    canSuspend: false,
    canChangeTier: false,
    canEditLeague: false,
    canRefund: false,
    canForceConfirm: false,
    canVoidMatch: false,
    canCloseSeason: false,
    canDeleteContent: false,
    canFeatureContent: false,
    canTransferOwnership: false,
  };
}

/**
 * Returns staff status, permission matrix, today's audit-write count, and
 * the global Staff Lens kill-switch state. Safe to call from any
 * authenticated client. Never throws on permission.
 */
export const getMyStaffStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const [adminRes, modRes, killRes] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
      supabase
        .from("feature_flags")
        .select("enabled")
        .eq("key", "staff_lens_enabled")
        .maybeSingle(),
    ]);

    const isAdmin = !adminRes.error && adminRes.data === true;
    const isModerator = !modRes.error && modRes.data === true;
    const isStaff = isAdmin || isModerator;
    // Default ON when the row doesn't exist or read errors (fail-open is fine
    // because the flag is a kill-switch, and admins can always disable it).
    const killSwitchEnabled = killRes.error || !killRes.data
      ? true
      : (killRes.data as any).enabled !== false;

    const permissions = derivePermissions(isAdmin, isModerator);

    if (!isStaff) {
      return {
        isStaff: false,
        isAdmin: false,
        isModerator: false,
        actionsToday: 0,
        killSwitchEnabled,
        permissions,
      };
    }

    let actionsToday = 0;
    try {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from("admin_audit_log")
        .select("id", { count: "exact", head: true })
        .eq("actor_user_id", userId)
        .gte("created_at", startOfDay.toISOString());
      actionsToday = count ?? 0;
    } catch {
      actionsToday = 0;
    }

    return {
      isStaff: true,
      isAdmin,
      isModerator,
      actionsToday,
      killSwitchEnabled,
      permissions,
    };
  });

/**
 * Admin-only: flip the global Staff Lens kill-switch. Writes an audit row.
 */
export const setStaffLensKillSwitch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { enabled: boolean }) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (isAdmin !== true) {
      throw new Error("Forbidden: admin role required");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("feature_flags")
      .select("*")
      .eq("key", "staff_lens_enabled")
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("feature_flags")
      .upsert(
        {
          key: "staff_lens_enabled",
          enabled: data.enabled,
          status: "ok",
          title: "Staff Lens master switch",
          message:
            "When off, the in-app staff overlay is disabled for all staff users regardless of their local preference.",
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("feature_flags")
      .select("*")
      .eq("key", "staff_lens_enabled")
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "system.staff_lens_toggle",
        targetTable: "feature_flags",
        targetId: "staff_lens_enabled",
        before,
        after,
        metadata: { enabled: data.enabled },
      });
    } catch (e) {
      console.warn("[setStaffLensKillSwitch] audit failed", e);
    }

    return { ok: true, enabled: data.enabled };
  });
