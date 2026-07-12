/**
 * Admin-only listing of session_email_dispatches for troubleshooting.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withAdminErrorReporting } from "./_report";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin"])
    .maybeSingle();
  if (!data) throw new Error("Admin access required");
}

export const listEmailDispatches = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      status?: string;
      template?: string;
      session_id?: string;
      recipient?: string;
      since_hours?: number;
      limit?: number;
    }) =>
      z
        .object({
          status: z.enum(["queued", "sent", "skipped", "failed"]).optional(),
          template: z.string().max(80).optional(),
          session_id: z.string().uuid().optional(),
          recipient: z.string().max(255).optional(),
          since_hours: z
            .number()
            .int()
            .min(1)
            .max(24 * 30)
            .optional(),
          limit: z.number().int().min(1).max(500).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "listEmailDispatches", args: data }, async () => {
      const { userId } = context as any;
      await assertAdmin(userId);
      const since = new Date(Date.now() - (data.since_hours ?? 24 * 7) * 60 * 60_000).toISOString();

      let q = supabaseAdmin
        .from("session_email_dispatches")
        .select(
          "id, session_id, template_name, window_key, source, status, reason, recipient_email, recipient_user_id, idempotency_key, message_id, is_test, created_at",
        )
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(data.limit ?? 200);

      if (data.status) q = q.eq("status", data.status);
      if (data.template) q = q.eq("template_name", data.template);
      if (data.session_id) q = q.eq("session_id", data.session_id);
      if (data.recipient) q = q.ilike("recipient_email", `%${data.recipient.toLowerCase()}%`);

      const { data: rows, error } = await q;
      if (error) throw new Error(error.message);

      // Stats over the same window (status counts).
      const { data: stats } = await supabaseAdmin
        .from("session_email_dispatches")
        .select("status")
        .gte("created_at", since);
      const counts = { queued: 0, sent: 0, skipped: 0, failed: 0 } as Record<string, number>;
      for (const r of stats ?? []) {
        const s = (r as any).status as string;
        if (counts[s] !== undefined) counts[s] += 1;
      }

      // Distinct templates for filter UI.
      const { data: tmpls } = await supabaseAdmin
        .from("session_email_dispatches")
        .select("template_name")
        .gte("created_at", since);
      const templates = Array.from(
        new Set((tmpls ?? []).map((r: any) => r.template_name as string)),
      ).sort();

      return { rows: rows ?? [], counts, templates, since };
    }),
  );
