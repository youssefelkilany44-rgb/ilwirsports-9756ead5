/**
 * Admin-only access logger for /admin/security-findings.
 *
 * Records that a staff user opened (or attempted to open) the Security
 * Findings console. Writes go to admin_audit_log via the shared helper.
 * Best-effort: never throws to the caller.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({
  outcome: z.enum(["granted", "denied"]).default("granted"),
  reason: z.string().max(200).optional(),
});

export const logSecurityFindingsAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Input.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    try {
      const { recordAdminAudit } = await import("@/lib/admin-audit.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // Verify admin role server-side; deny is still audited.
      const { data: isAdmin } = await supabaseAdmin.rpc("has_role", {
        _user_id: context.userId,
        _role: "admin",
      });
      const outcome = isAdmin ? data.outcome : "denied";
      await recordAdminAudit({
        actorId: context.userId,
        action: "admin.security_findings.access",
        resourceType: "admin_route",
        resourceId: "/admin/security-findings",
        metadata: { outcome, reason: data.reason ?? null },
      });
      return { ok: true as const, outcome, isAdmin: !!isAdmin };
    } catch (err) {
      console.warn("logSecurityFindingsAccess failed", err);
      return { ok: false as const };
    }
  });
