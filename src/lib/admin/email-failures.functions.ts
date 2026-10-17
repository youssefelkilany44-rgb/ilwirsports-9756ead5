/**
 * Admin-only listing of session_email_dispatches for troubleshooting.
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

/**
 * T034 stale-pending reaper.
 *
 * A `session_email_dispatches` row with status='sent' means "handed to the
 * provider". The provider confirmation arrives later as an `email_send_log`
 * row keyed by message_id. A row whose message_id has NO log entry after the
 * threshold is stuck in an unknown state — it may have delivered, bounced,
 * or been lost. The reaper does NOT rewrite the row (that would fabricate an
 * outcome); it raises one `admin_email_alerts` row so a human investigates,
 * deduplicated against an existing unacknowledged alert of the same type.
 *
 * Pure core in `pickStaleDispatchIds` for unit testing; the server fn is an
 * admin-only thin shell.
 */
export const STALE_AFTER_HOURS_DEFAULT = 24;
export const ALERT_TYPE = "email_provider_confirmation_timeout";

export function pickStaleDispatchIds(
  dispatches: Array<{
    id: string;
    message_id: string | null;
    created_at: string;
    template_name?: string | null;
    recipient_email?: string | null;
  }>,
  confirmedMessageIds: Set<string>,
  olderThanIso: string,
): Array<{ id: string; message_id: string; template_name?: string | null; recipient_email?: string | null }> {
  const out: Array<{ id: string; message_id: string; template_name?: string | null; recipient_email?: string | null }> = [];
  for (const r of dispatches) {
    if (!r.message_id) continue;
    if (confirmedMessageIds.has(r.message_id)) continue;
    if (r.created_at >= olderThanIso) continue;
    out.push({
      id: r.id,
      message_id: r.message_id,
      template_name: r.template_name ?? null,
      recipient_email: r.recipient_email ?? null,
    });
  }
  return out;
}

export const reapStaleEmailDispatches = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { older_than_hours?: number; limit?: number }) =>
    z
      .object({
        older_than_hours: z.number().int().min(1).max(24 * 14).optional(),
        limit: z.number().int().min(1).max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "reapStaleEmailDispatches", args: data }, async () => {
      const { userId } = context as any;
      await assertAdmin(userId);
      const olderThanHours = data.older_than_hours ?? STALE_AFTER_HOURS_DEFAULT;
      const limit = data.limit ?? 100;
      const olderThanIso = new Date(Date.now() - olderThanHours * 60 * 60_000).toISOString();

      const { data: rows } = await supabaseAdmin
        .from("session_email_dispatches")
        .select("id, message_id, template_name, recipient_email, created_at")
        .eq("status", "sent")
        .not("message_id", "is", null)
        .lt("created_at", olderThanIso)
        .order("created_at", { ascending: true })
        .limit(limit);
      const dispatches = (rows ?? []) as any[];
      const messageIds = dispatches.map((r) => r.message_id as string).filter(Boolean);
      const confirmed = new Set<string>();
      if (messageIds.length > 0) {
        const { data: logs } = await supabaseAdmin
          .from("email_send_log")
          .select("message_id")
          .in("message_id", messageIds);
        for (const l of (logs ?? []) as any[]) {
          if (l.message_id) confirmed.add(l.message_id as string);
        }
      }
      const stale = pickStaleDispatchIds(dispatches, confirmed, olderThanIso);

      if (stale.length === 0) {
        return { stale: 0 as const, alerted: false as const, ids: [] as string[] };
      }

      // Dedupe: one unacknowledged alert per type per window.
      const { data: existing } = await supabaseAdmin
        .from("admin_email_alerts")
        .select("id")
        .eq("alert_type", ALERT_TYPE)
        .is("acknowledged_at", null)
        .gte("created_at", olderThanIso)
        .limit(1);
      if ((existing ?? []).length > 0) {
        return { stale: stale.length, alerted: false as const, ids: stale.map((s) => s.id) };
      }

      await supabaseAdmin.from("admin_email_alerts").insert({
        alert_type: ALERT_TYPE,
        severity: stale.length >= 10 ? "critical" : stale.length >= 3 ? "warning" : "info",
        message: `${stale.length} session email(s) handed to the provider over ${olderThanHours}h ago have no delivery confirmation`,
        failure_count: stale.length,
        window_minutes: olderThanHours * 60,
        sample: stale.slice(0, 20).map((s) => ({
          dispatch_id: s.id,
          message_id: s.message_id,
          template: s.template_name,
          at: undefined,
        })),
      } as never);
      return { stale: stale.length, alerted: true as const, ids: stale.map((s) => s.id) };
    }),
  );
