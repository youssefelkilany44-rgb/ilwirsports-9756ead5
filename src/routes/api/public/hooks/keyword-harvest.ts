/** Daily autocomplete keyword harvest. pg_cron is the caller; browser sessions are not. */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { runKeywordHarvest } from "@/lib/article-keyword-harvest.server";

export const Route = createFileRoute("/api/public/hooks/keyword-harvest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await requireCronAuth(request);
        if (denied) return denied;
        try {
          const result = await runKeywordHarvest();
          return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          console.error("[keyword-harvest] failed", {
            code: error instanceof Error ? error.name : "unknown",
          });
          return Response.json({ ok: false, reason: "keyword_harvest_failed" }, {
            status: 503,
            headers: { "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});
