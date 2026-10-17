/**
 * Admin-only diagnostics for OTP / password-reset (auth) emails.
 *
 * Reads email_send_log, filters to template_name = 'auth_emails',
 * deduplicates by message_id (latest row wins), and returns
 * enqueued-vs-sent stats plus recent rows for the admin UI.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withAdminErrorReporting } from "./_report";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ADMIN_AUTHORITY_ROLES)
    .maybeSingle();
  if (!data) throw new Error("Admin access required");
}

function redact(e?: string | null) {
  if (!e) return null;
  const [l, d] = e.split("@");
  if (!l || !d) return "***";
  return `${l[0]}***@${d}`;
}

export type AuthEmailRow = {
  message_id: string | null;
  recipient_email: string | null;
  status: string;
  error_message: string | null;
  created_at: string;
};

export const getAuthEmailDiagnostics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sinceHours?: number; limit?: number } | undefined) =>
    z
      .object({
        sinceHours: z
          .number()
          .int()
          .min(1)
          .max(24 * 7)
          .optional(),
        limit: z.number().int().min(1).max(200).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "getAuthEmailDiagnostics", args: data }, async () => {
      const { userId } = context as any;
      await assertAdmin(userId);
      const sinceHours = data.sinceHours ?? 24;
      const since = new Date(Date.now() - sinceHours * 3600_000).toISOString();

      const { data: rows, error } = await supabaseAdmin
        .from("email_send_log")
        .select("id, message_id, recipient_email, status, error_message, created_at, template_name")
        .eq("template_name", "auth_emails")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) throw new Error(error.message);

      const latest = new Map<string, any>();
      for (const r of rows ?? []) {
        const key = (r as any).message_id ?? `__${(r as any).id}`;
        if (!latest.has(key)) latest.set(key, r);
      }

      const counts: Record<string, number> = {
        sent: 0,
        failed: 0,
        dlq: 0,
        bounced: 0,
        suppressed: 0,
        pending: 0,
      };
      const recent: AuthEmailRow[] = [];
      for (const r of latest.values()) {
        const s = (r as any).status as string;
        if (counts[s] !== undefined) counts[s] += 1;
        recent.push({
          message_id: (r as any).message_id,
          recipient_email: redact((r as any).recipient_email),
          status: s,
          error_message: (r as any).error_message,
          created_at: (r as any).created_at,
        });
      }

      recent.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      const total = latest.size;
      const delivered = counts.sent;
      const deliveryRate = total > 0 ? Math.round((delivered / total) * 1000) / 10 : null;

      return {
        windowHours: sinceHours,
        total,
        counts,
        deliveryRate,
        recent: recent.slice(0, data.limit ?? 50),
      };
    }),
  );
