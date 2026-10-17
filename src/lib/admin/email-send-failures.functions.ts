/**
 * Admin-only listing of email_send_log failures and threshold alerts.
 *
 * Used by the Admin → Email Health page to show:
 *  - Latest failed / dlq / bounced sends (deduplicated by message_id)
 *  - Failure counts in a rolling window
 *  - Unacknowledged alerts produced by the `email-send-failure-watch` cron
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

export type RecentEmailFailure = {
  message_id: string | null;
  template_name: string | null;
  recipient_email: string | null;
  status: string;
  error_message: string | null;
  created_at: string;
};

export const listRecentEmailSendFailures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sinceHours?: number; limit?: number }) =>
    z
      .object({
        sinceHours: z
          .number()
          .int()
          .min(1)
          .max(24 * 30)
          .optional(),
        limit: z.number().int().min(1).max(200).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "listRecentEmailSendFailures", args: data }, async () => {
      const { userId } = context as any;
      await assertAdmin(userId);
      const sinceHours = data.sinceHours ?? 24;
      const since = new Date(Date.now() - sinceHours * 3600_000).toISOString();

      // Pull all rows in the window, then dedupe by message_id (latest row wins).
      const { data: rows, error } = await supabaseAdmin
        .from("email_send_log")
        .select("id, message_id, template_name, recipient_email, status, error_message, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) throw new Error(error.message);

      const latest = new Map<string, any>();
      for (const r of rows ?? []) {
        const key = (r as any).message_id ?? `__${(r as any).id}`;
        if (!latest.has(key)) latest.set(key, r);
      }

      const counts = {
        sent: 0,
        failed: 0,
        dlq: 0,
        bounced: 0,
        suppressed: 0,
        pending: 0,
      } as Record<string, number>;
      const failures: RecentEmailFailure[] = [];
      for (const r of latest.values()) {
        const s = (r as any).status as string;
        if (counts[s] !== undefined) counts[s] += 1;
        if (s === "failed" || s === "dlq" || s === "bounced") {
          failures.push({
            message_id: (r as any).message_id,
            template_name: (r as any).template_name,
            recipient_email: redact((r as any).recipient_email),
            status: s,
            error_message: (r as any).error_message,
            created_at: (r as any).created_at,
          });
        }
      }

      failures.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      return {
        windowHours: sinceHours,
        counts,
        total: latest.size,
        failures: failures.slice(0, data.limit ?? 50),
      };
    }),
  );

export const listEmailAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { onlyOpen?: boolean; limit?: number } | undefined) =>
    z
      .object({
        onlyOpen: z.boolean().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "listEmailAlerts", args: data }, async () => {
      const { userId } = context as any;
      await assertAdmin(userId);
      let q = supabaseAdmin
        .from("admin_email_alerts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(data.limit ?? 20);
      if (data.onlyOpen) q = q.is("acknowledged_at", null);
      const { data: alerts, error } = await q;
      if (error) throw new Error(error.message);
      return { alerts: alerts ?? [] };
    }),
  );

export const acknowledgeEmailAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) =>
    withAdminErrorReporting(
      { action: "acknowledgeEmailAlert", args: data, critical: true },
      async () => {
        const { userId } = context as any;
        await assertAdmin(userId);
        const { error } = await supabaseAdmin
          .from("admin_email_alerts")
          .update({ acknowledged_at: new Date().toISOString(), acknowledged_by: userId })
          .eq("id", data.id);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    ),
  );
