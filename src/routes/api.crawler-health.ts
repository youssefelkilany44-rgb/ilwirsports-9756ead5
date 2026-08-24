/**
 * GET /api/crawler-health — live JSON report for monitoring/AdSense review.
 * Read-only, no user data, safe to expose.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { getCrawlerHealthStatus } from "@/lib/crawler-health.functions";

export const Route = createFileRoute("/api/crawler-health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const report = await getCrawlerHealthStatus();
          return new Response(JSON.stringify(report), {
            status: report.ok ? 200 : 503,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=300",
            },
          });
        } catch (e) {
          return new Response(
            JSON.stringify({ ok: false, error: (e as Error).message }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }
      },
    },
  },
});
