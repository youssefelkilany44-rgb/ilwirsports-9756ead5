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
  canCancelSession: boolean;
  canDeleteContent: boolean;
  canFeatureContent: boolean;
  canTransferOwnership: boolean;
};

/**
 * Staff roles the Lens understands, beyond admin/moderator.
 *
 * `app_role` has carried super_admin, store_manager and tournament_manager
 * since migration 20260510163628, and `admin.functions.ts` grants them real
 * capabilities (`store_manager -> orders.write`,
 * `tournament_manager -> tournaments.write`). The Lens asked only two
 * questions — has_role(admin) and has_role(moderator) — so all three roles
 * came back `isStaff: false`: the chip never rendered, and every action was
 * refused with "Your staff role can't do this". A super_admin, the highest
 * role in the enum, was treated as a member of the public.
 *
 * The grants below mirror ROLE_PERMISSIONS in admin.functions.ts. One rule,
 * two surfaces.
 */
export type ExtraStaffRole = "super_admin" | "store_manager" | "tournament_manager";

export const EXTRA_STAFF_ROLES: readonly ExtraStaffRole[] = [
  "super_admin",
  "store_manager",
  "tournament_manager",
];

const EMPTY_PERMISSIONS: StaffPermissions = {
  canSuspend: false,
  canChangeTier: false,
  canEditLeague: false,
  canRefund: false,
  canForceConfirm: false,
  canVoidMatch: false,
  canCloseSeason: false,
  canCancelSession: false,
  canDeleteContent: false,
  canFeatureContent: false,
  canTransferOwnership: false,
};

/** Mirrors admin.functions.ts ROLE_PERMISSIONS for the non-admin staff roles. */
const EXTRA_ROLE_GRANTS: Record<ExtraStaffRole, Partial<StaffPermissions>> = {
  // super_admin is admin's superset; handled as admin below, listed here so the
  // role is never silently unmapped.
  super_admin: {},
  // orders.write
  store_manager: { canRefund: true },
  // tournaments.write — the competition actions, and nothing else.
  tournament_manager: {
    canEditLeague: true,
    canForceConfirm: true,
    canVoidMatch: true,
    canCloseSeason: true,
    canCancelSession: true,
  },
};

export function derivePermissions(
  isAdmin: boolean,
  isModerator: boolean,
  extraRoles: readonly ExtraStaffRole[] = [],
): StaffPermissions {
  if (isAdmin || extraRoles.includes("super_admin")) {
    return {
      canSuspend: true,
      canChangeTier: true,
      canEditLeague: true,
      canRefund: true,
      canForceConfirm: true,
      canVoidMatch: true,
      canCloseSeason: true,
      canCancelSession: true,
      canDeleteContent: true,
      canFeatureContent: true,
      canTransferOwnership: true,
    };
  }
  // A moderator who is also a store_manager gets both sets — grants union,
  // they never cancel each other out.
  const base: StaffPermissions = isModerator ? moderatorPermissions() : { ...EMPTY_PERMISSIONS };
  for (const role of extraRoles) {
    for (const [key, value] of Object.entries(EXTRA_ROLE_GRANTS[role] ?? {})) {
      if (value) base[key as keyof StaffPermissions] = true;
    }
  }
  return base;
}

function moderatorPermissions(): StaffPermissions {
  return {
    ...EMPTY_PERMISSIONS,
    canSuspend: true,
    canForceConfirm: true,
    canDeleteContent: true,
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

    const [adminRes, modRes, killRes, ...extraRes] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
      supabase
        .from("feature_flags")
        .select("enabled")
        .eq("key", "staff_lens_enabled")
        .maybeSingle(),
      ...EXTRA_STAFF_ROLES.map((role) =>
        supabase.rpc("has_role", { _user_id: userId, _role: role }),
      ),
    ]);

    const extraRoles = EXTRA_STAFF_ROLES.filter(
      (_role, i) => !extraRes[i]?.error && extraRes[i]?.data === true,
    );
    const isAdmin =
      (!adminRes.error && adminRes.data === true) || extraRoles.includes("super_admin");
    const isModerator = !modRes.error && modRes.data === true;
    const isStaff = isAdmin || isModerator || extraRoles.length > 0;
    // Default ON when the row doesn't exist or read errors (fail-open is fine
    // because the flag is a kill-switch, and admins can always disable it).
    const killSwitchEnabled =
      killRes.error || !killRes.data ? true : (killRes.data as any).enabled !== false;

    const permissions = derivePermissions(isAdmin, isModerator, extraRoles);

    if (!isStaff) {
      return {
        isStaff: false,
        isAdmin: false,
        isModerator: false,
        roles: [] as ExtraStaffRole[],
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
      roles: extraRoles,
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

    const { error } = await supabaseAdmin.from("feature_flags").upsert(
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
