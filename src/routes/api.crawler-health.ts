/**
 * GET /api/crawler-health — live JSON report for monitoring/AdSense review.
 * Read-only, no user data, safe to expose.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { computeCrawlerHealthStatus } from "@/lib/crawler-health.functions";

export const Route = createFileRoute("/api/crawler-health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          // Server routes execute in an HTTP request context. Run the
          // underlying server implementation directly; a serverFn RPC call
          // here relies on a hash registry and failed in production.
          const report = await computeCrawlerHealthStatus();
          return new Response(JSON.stringify(report), {
            status: report.ok ? 200 : 503,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=300",
            },
          });
        } catch {
          // Do not disclose internal server-function hashes or provider errors.
          return new Response(
            JSON.stringify({ ok: false, error: "crawler_health_unavailable" }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }
      },
    },
  },
});
