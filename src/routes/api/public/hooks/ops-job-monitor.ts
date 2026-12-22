/**
 * Cron-only hook: report scheduled jobs that are not running.
 *
 * Eight jobs sat switched off for at least seventeen days in December 2026 and
 * nothing anywhere noticed. The database side (public.ops_job_monitor_v1)
 * computes the three outcomes, because only SQL can read cron.job and
 * cron.job_run_details; this hook turns a non-empty report into an email.
 *
 * Three outcomes, all of them alert:
 *   inactive    cron.job.active is false, or the job is gone from the scheduler
 *   stale       no successful run inside twice that job's own interval
 *   blind       the monitor cannot see run history, so it must not imply health
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

type Violation = { job: string; state: string; detail?: string };
type Report = { checked_at?: string; blind?: string | null; violations?: Violation[] };

const MAX_RECIPIENTS = 5;

/** Admins and super-admins, resolved the same way the reversal alert does. */
async function alertRecipients(): Promise<string[]> {
  const { data: roles, error } = await supabaseAdmin
    .from("user_roles")
    .select("user_id, role")
    .in("role", ["admin", "super_admin"]);
  if (error || !roles) return [];
  const ids = [...new Set((roles as Array<{ user_id?: string | null }>).map((r) => r.user_id).filter((v): v is string => Boolean(v)))];
  const emails: string[] = [];
  for (const id of ids.slice(0, MAX_RECIPIENTS)) {
    try {
      const { data } = await (supabaseAdmin as any).auth.admin.getUserById(id);
      const email = data?.user?.email;
      if (typeof email === "string" && email.includes("@")) emails.push(email);
    } catch {
      // A missing address must not stop the alert reaching the others.
    }
  }
  return [...new Set(emails)];
}

function summarise(report: Report): string {
  if (report.blind) return `blind: ${report.blind}`;
  return (report.violations ?? []).map((v) => `${v.job}:${v.state}`).join(",").slice(0, 400);
}

export const Route = createFileRoute("/api/public/hooks/ops-job-monitor")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await requireCronAuth(request);
        if (denied) return denied;
        let report: Report = {};
        try {
          report = (await request.json()) as Report;
        } catch {
          report = {};
        }
        const violations = Array.isArray(report.violations) ? report.violations : [];
        const blind = typeof report.blind === "string" && report.blind.length > 0 ? report.blind : null;
        if (!blind && violations.length === 0) {
          // Nothing to say. Silence is the healthy outcome, not a send.
          return Response.json({ ok: true, alerted: false, violations: 0 });
        }

        const recipients = await alertRecipients();
        if (recipients.length === 0) {
          // Loud rather than quiet: the alert had nowhere to go.
          console.error("[ops-job-monitor] no admin recipient; report was", summarise(report));
          return Response.json({ ok: false, alerted: false, reason: "no_recipient" }, { status: 500 });
        }

        // One email per distinct report shape, so a job that stays broken sends
        // one alert an hour rather than one every run of the monitor.
        const idempotencyKey = `ops-job-monitor-${new Date().toISOString().slice(0, 13)}-${summarise(report).length}`;
        const results: Array<{ sent: boolean; reason?: string }> = [];
        for (const recipientEmail of recipients) {
          try {
            const result = await sendTransactionalEmailServer({
              templateName: "ops-job-monitor-alert",
              recipientEmail,
              idempotencyKey,
              templateData: {
                checkedAt: report.checked_at ?? new Date().toISOString(),
                blind,
                violations,
                dashboardUrl: "https://ilwirsports.app/admin/errors",
              },
            });
            results.push(result.sent ? { sent: true } : { sent: false, reason: result.reason });
          } catch (error) {
            results.push({ sent: false, reason: error instanceof Error ? error.message : "send_failed" });
          }
        }
        const sent = results.filter((r) => r.sent).length;
        return Response.json(
          { ok: sent > 0, alerted: sent > 0, sent, blind: Boolean(blind), violations: violations.length },
          { status: sent > 0 ? 200 : 502 },
        );
      },
    },
  },
});
