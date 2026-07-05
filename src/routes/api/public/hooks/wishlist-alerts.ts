/**
 * Autonomous wishlist alert hook.
 *
 * Triggered automatically by DB triggers on real state changes
 * (product_variants.stock/price_cents, products.price_cents) via
 * net.http_post from public._wishlist_alerts_notify(). Also safely
 * pollable — drains any queued events on each call.
 *
 * Auth: requires the cron_secret bearer (same as session-reminders).
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

export const Route = createFileRoute("/api/public/hooks/wishlist-alerts")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const unauth = await requireCronAuth(ctx.request);
        if (unauth) return unauth;
        const { drainWishlistAlerts } = await import("@/lib/wishlist-alerts.server");
        try {
          const result = await drainWishlistAlerts(50);
          return Response.json({ ok: true, ...result });
        } catch (err) {
          console.error("[wishlist-alerts] drain failed", err);
          // Always 200 — never let pg_net retry-loop.
          return Response.json({ ok: false, error: (err as Error).message });
        }
      },
    },
  },
});
