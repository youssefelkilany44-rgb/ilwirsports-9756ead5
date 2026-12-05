/** Daily cron: emails unused free-claim reward codes every 14 days (consented users only). */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

export const Route = createFileRoute("/api/public/hooks/free-reward-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        try {
          const { runFreeReward14dEmailLoop } = await import("@/lib/store/free-reward-14d-email.server");
          return Response.json({ ok: true, ...(await runFreeReward14dEmailLoop()) });
        } catch (e) {
          return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
        }
      },
    },
  },
});
