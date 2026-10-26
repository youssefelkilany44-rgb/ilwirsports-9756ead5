import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { runSessionReviewReminders } from "@/lib/session-review/reminders.server";

/**
 * Session review reminders cron. Scheduled every 10 minutes by pg_cron with the
 * vault secret `cron_secret` (see the schedule in the spec 023 report). Each run
 * reads a bounded batch of sessions and delivers only reminders that are due.
 * The response carries counts only: no addresses, ids or titles.
 */
export const Route = createFileRoute("/api/public/hooks/session-review-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        try {
          const result = await runSessionReviewReminders({ now: new Date() });
          return Response.json({ ok: true, ...result });
        } catch (error) {
          console.warn("[session-review-reminders] run failed", {
            code: (error as any)?.code ?? "unknown",
          });
          return Response.json(
            { ok: false, error: "Session review reminders could not be processed." },
            { status: 500 },
          );
        }
      },
    },
  },
});
