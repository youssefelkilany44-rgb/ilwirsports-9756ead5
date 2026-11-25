/** Spec 036 Article Autopilot. pg_cron is the caller; browser sessions are not. */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { runArticlePipelineTick } from "@/lib/article-pipeline.server";

export const Route = createFileRoute("/api/public/hooks/article-autopilot")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await requireCronAuth(request);
        if (denied) return denied;
        try {
          const result = await runArticlePipelineTick();
          const pipeline = "pipeline" in result ? result.pipeline : null;
          const unavailable = pipeline === "unavailable" || pipeline === "blocked";
          return Response.json({ ok: !unavailable, mode: "autonomous", ...result }, {
            status: unavailable ? 503 : 200,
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
