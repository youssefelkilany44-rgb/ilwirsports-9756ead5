/**
 * Email health checks for the Admin Email Health dashboard.
 *
 * ILWIR uses a single verified sender domain for
 * BOTH auth and transactional email via Lovable Emails. The domain itself is
 * defined once, as MAIL_DOMAIN in src/lib/email/router.ts — do not restate it
 * here. A hardcoded copy went stale when the domain moved and left this module,
 * and the Admin Email Health panel it feeds, naming the wrong domain during a
 * live delivery outage. This module reads
 * delivery stats out of `email_send_log` and the suppression list.
 *
 * The legacy dual-domain helpers (Resend / auth.ilwirsports.app) have been
 * removed — see src/lib/email/router.ts for the single-domain policy.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { MAIL_DOMAIN } from "@/lib/email/router";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

/**
 * Spec 014 T-014-059 — this module reads `email_send_log` and
 * `suppressed_emails` through supabaseAdmin (service role, RLS bypassed), so it
 * must assert the admin role itself. It previously carried only
 * `requireSupabaseAuth`, which let ANY signed-in ordinary member call it and
 * receive delivery statistics and the suppression-list count. Proven live: a
 * non-admin member received total=10, suppressionCount=5.
 */
async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ADMIN_AUTHORITY_ROLES)
    .maybeSingle();
  if (!data) throw new Error("Admin access required");
}

export type MailStats = {
  windowHours: number;
  total: number;
  sent: number;
  failed: number;
  suppressed: number;
  bounced: number;
  complained: number;
  pending: number;
  deliveryRate: number;
  bounceRate: number;
  suppressionCount: number;
  authTotal: number;
  appTotal: number;
};

export const getMailDomainStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { windowHours?: number }) => ({
    windowHours: Math.max(1, Math.min(720, input?.windowHours ?? 168)),
  }))
  .handler(async ({ data, context }): Promise<MailStats> => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const sinceIso = new Date(Date.now() - data.windowHours * 3600 * 1000).toISOString();

    const { data: rows } = await supabaseAdmin
      .from("email_send_log")
      .select("message_id, status, template_name, created_at")
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(5000);

    const latest = new Map<string, { status: string; template: string }>();
    for (const r of rows ?? []) {
      const id = (r as any).message_id ?? `__${(r as any).created_at}`;
      if (!latest.has(id))
        latest.set(id, {
          status: (r as any).status,
          template: (r as any).template_name ?? "",
        });
    }
    const counts: Record<string, number> = {};
    let authTotal = 0;
    let appTotal = 0;
    for (const v of latest.values()) {
      counts[v.status] = (counts[v.status] ?? 0) + 1;
      if (v.template === "auth_emails") authTotal++;
      else appTotal++;
    }

    const total = latest.size;
    const sent = counts.sent ?? 0;
    const failed = (counts.failed ?? 0) + (counts.dlq ?? 0);
    const suppressed = counts.suppressed ?? 0;
    const bounced = counts.bounced ?? 0;
    const complained = counts.complained ?? 0;
    const pending = counts.pending ?? 0;

    const { count: suppressionCount } = await supabaseAdmin
      .from("suppressed_emails")
      .select("*", { count: "exact", head: true });

    const rate = (n: number) => (total > 0 ? n / total : 0);
    return {
      windowHours: data.windowHours,
      total,
      sent,
      failed,
      suppressed,
      bounced,
      complained,
      pending,
      deliveryRate: rate(sent),
      bounceRate: rate(bounced),
      suppressionCount: suppressionCount ?? 0,
      authTotal,
      appTotal,
    };
  });

export const MAIL_SENDER_DOMAIN = MAIL_DOMAIN;
