/**
 * Admin-only: read the permission-denied analytics breakdown.
 * Mirrors `assertAdmin` pattern used by the other admin server fns.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const Input = z.object({
  days: z.number().int().min(1).max(90).default(7),
});

export const getPermissionDeniedBreakdown = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = (context as any).userId as string;

    // Hard role gate — independent of the SECURITY DEFINER guard inside the
    // RPC so a misconfiguration can't silently leak non-admin reads.
    const { data: roles, error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (roleErr) throw new Error(roleErr.message);
    if (!hasAdminAuthority((roles ?? []).map((r: any) => r.role))) {
      throw new Error("Admin access required");
    }

    const { data: rows, error } = await supabaseAdmin.rpc("permission_denied_breakdown", {
      _days: data.days,
    } as never);
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{
      route: string;
      code: string;
      intent: string;
      event_count: number;
      unique_users: number;
      last_seen: string;
    }>;
  });
