/** Cron (every 2 min): one reminder email for HitPay payments left unfinished ~25 min in. */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

export const Route = createFileRoute("/api/public/hooks/abandoned-payment-reminders")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        try {
          const { runAbandonedPaymentReminders } = await import("@/lib/store/abandoned-payment-reminder.server");
          return Response.json({ ok: true, ...(await runAbandonedPaymentReminders()) });
        } catch (e) {
          return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
        }
      },
    },
  },
});
