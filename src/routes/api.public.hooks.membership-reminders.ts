/**
 * Cron endpoint — runs daily, called by pg_cron.
 *
 * Responsibilities (all idempotent, latched in DB):
 *  1. Grace sweep — flips `past_due`/`cancelled` rows whose `period_end` has
 *     passed to `expired` (the effective "free" state).
 *  2. T-3 renewal/end reminders — for any membership in `active` or
 *     `cancelled` status whose `period_end` is ~3 days away and which has
 *     not yet been reminded for THIS cycle. Sends in-app notification
 *     (always) + email (best-effort).
 *
 * Auth: same `apikey` pattern as other public cron hooks. The route is
 * `/api/public/*` so it bypasses auth at the edge; we still require the
 * caller to present a valid Supabase publishable/anon key as a soft gate
 * so random internet traffic can't trigger it.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const Route = createFileRoute("/api/public/hooks/membership-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Soft auth — require an apikey header that matches our anon key.
        const apikey = request.headers.get("apikey") || request.headers.get("x-api-key");
        const expected =
          process.env.SUPABASE_PUBLISHABLE_KEY ||
          process.env.SUPABASE_ANON_KEY ||
          process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
        if (!apikey || !expected || apikey !== expected) {
          return new Response("unauthorized", { status: 401 });
        }

        let graceCount = 0;
        let reminderCount = 0;
        const errors: string[] = [];

        // 1. Grace sweep.
        try {
          const { data, error } = await supabaseAdmin.rpc("process_membership_grace");
          if (error) errors.push(`grace: ${error.message}`);
          else graceCount = (data as number) ?? 0;
        } catch (e) {
          errors.push(`grace: ${(e as Error).message}`);
        }

        // 2. T-3 reminders.
        const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
        const windowStart = inHours(60); // 2.5 days from now
        const windowEnd = inHours(84);   // 3.5 days from now

        try {
          const { data: rows, error } = await supabaseAdmin
            .from("memberships")
            .select("user_id, tier, status, period_end, cancel_at_period_end, renewal_reminder_period_end")
            .in("status", ["active", "cancelled"])
            .gte("period_end", windowStart)
            .lte("period_end", windowEnd);
          if (error) errors.push(`fetch: ${error.message}`);

          if (rows && rows.length) {
            const { sendMembershipRenewalReminder } = await import(
              "@/lib/membership-emails.server"
            );
            for (const row of rows) {
              // Skip if already reminded for THIS cycle's period_end.
              if (
                row.renewal_reminder_period_end &&
                new Date(row.renewal_reminder_period_end).toISOString() ===
                  new Date(row.period_end as string).toISOString()
              ) continue;
              const cancelling = !!row.cancel_at_period_end || row.status === "cancelled";
              const res = await sendMembershipRenewalReminder({
                userId: row.user_id as string,
                tier: row.tier as string,
                cancelAtPeriodEnd: cancelling,
                periodEnd: row.period_end as string,
              });
              if (res.ok) reminderCount += 1;
            }
          }
        } catch (e) {
          errors.push(`reminders: ${(e as Error).message}`);
        }

        return Response.json({
          ok: true,
          graceCount,
          reminderCount,
          errors: errors.length ? errors : undefined,
          ranAt: new Date().toISOString(),
        });
      },
    },
  },
});
