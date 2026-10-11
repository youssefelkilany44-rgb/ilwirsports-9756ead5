/**
 * Cron hook — publishes `scheduled` products whose `publish_at` has elapsed.
 *
 * Spec 019 T104 / FR-019-02: unlike `publish-scheduled.ts` (articles), this hook
 * does NOT flip rows in SQL. It routes each due product through the product
 * authority (`publishScheduledProduct`), which runs the same readiness gate and
 * the same atomic publish RPC as the manual path. The pg_cron job
 * `ilwir-publish-due-products` (migration 20261009200200) calls it every 5
 * minutes. Sport-agnostic: every product, no priority.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/publish-due-products")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Server-only modules load inside the handler (push-gate R2).
        const { requireCronAuth } = await import("@/lib/cron-auth.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { publishScheduledProduct } = await import("@/lib/store/product-authority.server");
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        const nowIso = new Date().toISOString();
        const { data, error } = await supabaseAdmin
          .from("products")
          .select("id")
          .eq("status", "scheduled")
          .lte("publish_at", nowIso);
        if (error) {
          return new Response(JSON.stringify({ ok: false, error: error.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        const published: string[] = [];
        const blocked: Array<{ product_id: string; reasons: string[] }> = [];
        for (const row of (data ?? []) as Array<{ id: string }>) {
          try {
            const result = await publishScheduledProduct(row.id);
            if (result.ok) published.push(result.productId);
            else blocked.push({ product_id: result.productId, reasons: result.reasons });
          } catch (e) {
            blocked.push({ product_id: row.id, reasons: [e instanceof Error ? e.message : "publish_failed"] });
          }
        }

        return Response.json({
          ok: true,
          published: published.length,
          product_ids: published,
          blocked,
          at: nowIso,
        });
      },
    },
  },
});
