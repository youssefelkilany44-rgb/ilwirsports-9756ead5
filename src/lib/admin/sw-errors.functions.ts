/**
 * Admin-only: list recent firebase-sw error reports stored in `client_errors`
 * (the firebase-messaging-sw.js posts via /api/public/sw-error which writes
 * here via report_client_error). Filters mirror the SW payload `kind`,
 * `context.kind`, `context.permissionState`, and `context.context` fields.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const Input = z.object({
  limit: z.number().int().min(1).max(500).default(100),
  kind: z
    .enum(["error", "unhandledrejection", "fetch", "notificationclick", "backgroundmessage"])
    .optional(),
  permissionState: z.string().max(32).optional(),
  context: z.string().max(64).optional(),
});

export type SwErrorRow = {
  id: string;
  created_at: string;
  last_seen_at: string;
  occurrences: number;
  message: string;
  stack: string | null;
  route: string | null;
  user_agent: string | null;
  // Matches supabase JSON column shape (indexable, non-null values).
  context: Record<string, unknown> | null | any;
};

export const listSwErrors = createServerFn({ method: "POST" })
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
      .select(
        "id, created_at, last_seen_at, occurrences, message, stack, route, user_agent, context",
      )
      .eq("source", "firebase-sw")
      .order("last_seen_at", { ascending: false })
      .limit(data.limit);

    if (data.kind) q = q.contains("context", { kind: data.kind } as never);
    if (data.permissionState)
      q = q.contains("context", { permissionState: data.permissionState } as never);
    if (data.context) q = q.contains("context", { context: data.context } as never);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []) as SwErrorRow[];
  });
