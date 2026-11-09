/** Spec 036 Article Autopilot. pg_cron is the caller; browser sessions are not. */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { runAutopilotTick } from "@/lib/article-autopilot.server";

export const Route = createFileRoute("/api/public/hooks/article-autopilot")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await requireCronAuth(request);
        if (denied) return denied;
        try {
          const result = await runAutopilotTick();
          return Response.json({ ok: true, mode: "autonomous", ...result }, {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          console.error("[article-autopilot] tick failed", {
            code: error instanceof Error ? error.name : "unknown",
          });
          return Response.json({ ok: false, reason: "agent_tick_failed" }, {
            status: 503,
            headers: { "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});
