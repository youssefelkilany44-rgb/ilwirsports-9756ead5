import { applyStablePage, toListPage } from "@/lib/admin-list-page";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withAdminErrorReporting } from "./_report";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const OUTCOMES = ["success", "access_denied", "role_check_failed", "redirected"] as const;

/**
 * Record an admin login / role-check attempt. Called by the admin login page
 * once Supabase has produced a session (so we always have an actor id).
 */
export const recordAdminLoginAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      outcome: (typeof OUTCOMES)[number];
      method: "password" | "google";
      isStaff: boolean;
      roles: string[];
      redirectedTo?: string;
    }) =>
      z
        .object({
          outcome: z.enum(OUTCOMES),
          method: z.enum(["password", "google"]),
          isStaff: z.boolean(),
          roles: z.array(z.string().max(64)).max(16),
          redirectedTo: z.string().max(255).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting(
      { action: "recordAdminLoginAttempt", args: data, critical: true },
      async () => {
        const { userId, claims } = context as any;
        const email = claims?.email ?? null;
        await supabaseAdmin.from("admin_audit_log").insert({
          actor_id: userId,
          actor_email: email,
          action: "admin_login_attempt",
          resource_type: "admin_login",
          resource_id: null,
          metadata: {
            outcome: data.outcome,
            method: data.method,
            isStaff: data.isStaff,
            roles: data.roles,
            redirectedTo: data.redirectedTo ?? null,
          },
        } as never);
        return { ok: true };
      },
    ),
  );

/** List recent admin audit entries (admin-only). */
export const listAdminAuditLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { action?: string; limit?: number; offset?: number; from?: string; to?: string }) =>
    z
      .object({
        action: z.string().max(64).optional(),
        limit: z.number().int().min(1).max(500).optional(),
        offset: z.number().int().min(0).optional(),
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "listAdminAuditLog", args: data }, async () => {
      const { userId } = context as any;
      const { data: rolesRow } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);
      const roles = (rolesRow ?? []).map((r: any) => r.role);
      if (!hasAdminAuthority(roles)) throw new Error("Admin access required");

      // 021 T030: the exact total comes from the same query as the page; a page is never its own total.
      const offset = data.offset ?? 0;
      const limit = data.limit ?? 200;
      let q = supabaseAdmin
        .from("admin_audit_log")
        .select(
          "id, actor_id, actor_email, action, resource_type, resource_id, metadata, created_at",
          { count: "exact" },
        );
      if (data.action) q = q.eq("action", data.action);
      if (data.from) q = q.gte("created_at", data.from);
      if (data.to) q = q.lte("created_at", data.to);
      return toListPage(await applyStablePage(q, { column: "created_at", offset, limit }), { offset, limit });
    }),
  );

/** Debug snapshot for the /admin/debug panel. */
export const getAdminDebugSnapshot = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    withAdminErrorReporting({ action: "getAdminDebugSnapshot" }, async () => {
      const { userId, claims, supabase } = context as any;
      const { data: rolesRow, error: rolesErr } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);
      const roles = (rolesRow ?? []).map((r: any) => r.role);
      const STAFF = ["admin", "moderator", "store_manager", "tournament_manager"];
      const staff = roles.filter((r: string) => STAFF.includes(r));

      // Probe profile read via the user-scoped client (RLS) so the panel
      // surfaces the same shape the app guards see.
      const { data: profile, error: profileErr } = await supabase
        .from("profiles")
        .select("id, display_name, onboarded, created_at")
        .eq("id", userId)
        .maybeSingle();

      return {
        userId,
        email: claims?.email ?? null,
        claims: {
          aud: claims?.aud ?? null,
          role: claims?.role ?? null,
          exp: claims?.exp ?? null,
          iat: claims?.iat ?? null,
          provider: claims?.app_metadata?.provider ?? null,
        },
        roles,
        staffRoles: staff,
        isStaff: staff.length > 0,
        isAdmin: hasAdminAuthority(roles),
        rolesError: rolesErr?.message ?? null,
        profile: profile ?? null,
        profileError: profileErr?.message ?? null,
        generatedAt: new Date().toISOString(),
      };
    }),
  );
