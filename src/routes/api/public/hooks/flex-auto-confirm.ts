/**
 * pg_cron hook: auto-confirm flex match results stuck in `pending_confirm`
 * for more than 48h. Runs hourly.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { runAutoConfirmStaleFlexResults } from "@/lib/flex-leagues.functions";

export const Route = createFileRoute("/api/public/hooks/flex-auto-confirm")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = await requireCronAuth(request);
        if (unauthorized) return unauthorized;
        const result = await runAutoConfirmStaleFlexResults();
        return new Response(JSON.stringify({ ok: true, ...result }), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
