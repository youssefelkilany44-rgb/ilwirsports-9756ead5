/**
 * Admin-only: list recent `admin-rpc` error reports stored in `client_errors`
 * (written by `withAdminErrorReporting` via `reportServerError`). Filters by
 * action name and the critical flag stored in `context`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const Input = z.object({
  limit: z.number().int().min(1).max(500).default(100),
  action: z.string().max(80).optional(),
  critical: z.enum(["all", "true", "false"]).default("all"),
});

export type AdminRpcErrorRow = {
  id: string;
  created_at: string;
  last_seen_at: string;
  occurrences: number;
  message: string;
  stack: string | null;
  context: Record<string, unknown> | null | any;
};

export const listAdminRpcErrors = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = (context as any).userId as string;

    const { data: roles, error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (roleErr) throw new Error(roleErr.message);
    if (!hasAdminAuthority((roles ?? []).map((r: any) => r.role))) {
      throw new Error("Admin access required");
    }

    let q = supabaseAdmin
      .from("client_errors")
      .select("id, created_at, last_seen_at, occurrences, message, stack, context")
      .eq("source", "admin-rpc")
      .order("last_seen_at", { ascending: false })
      .limit(data.limit);

    if (data.action) q = q.contains("context", { action: data.action } as never);
    if (data.critical !== "all")
      q = q.contains("context", { critical: data.critical === "true" } as never);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []) as AdminRpcErrorRow[];
  });
