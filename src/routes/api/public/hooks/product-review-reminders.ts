/**
 * Hourly post-purchase / post-claim product review reminder hook.
 *
 * Sends idempotent `product-review-request` emails to verified signed-in buyers
 * and free claimants 1–24 hours after digital/free fulfillment (or after delivery)
 * who have not yet reviewed the product.
 *
 * Auth: requires the cron_secret bearer (same as wishlist-alerts).
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

export const Route = createFileRoute("/api/public/hooks/product-review-reminders" as any)({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const unauth = await requireCronAuth(ctx.request);
        if (unauth) return unauth;

        const now = Date.now();
        const olderThan = new Date(now - 60 * 60 * 1000).toISOString(); // >= 1h ago
        const newerThan = new Date(now - 72 * 60 * 60 * 1000).toISOString(); // <= 72h ago

        try {
          const { data: orders, error } = await (supabaseAdmin as any)
            .from("orders")
            .select(
              "id, user_id, status, payment_mode, shipping_name, created_at, order_items(product_title, product_variants:variant_id(product_id, products:product_id(id, title, slug, product_kind, delivery_method)))",
            )
            .not("user_id", "is", null)
            .in("status", ["paid", "delivered"])
            .or("payment_mode.is.null,payment_mode.neq.sandbox")
            .gte("created_at", newerThan)
            .lte("created_at", olderThan)
            .limit(40);

          if (error) {
            return Response.json({ ok: false, error: "orders_read_failed" }, { status: 500 });
          }

          let sent = 0;
          let skipped = 0;
          for (const ord of (orders ?? []) as any[]) {
            const firstItem = (ord.order_items ?? [])[0];
            const prod = firstItem?.product_variants?.products;
            if (!prod?.id || !ord.user_id) {
              skipped += 1;
              continue;
            }
            const isInstant =
              ord.payment_mode === "free" ||
              prod.product_kind === "digital_download" ||
              prod.product_kind === "power_up" ||
              prod.delivery_method === "digital_download" ||
              prod.delivery_method === "instant_power_up";
            if (!isInstant && ord.status !== "delivered") {
              skipped += 1;
              continue;
            }

            // Skip if user already reviewed this product
            const { data: existing } = await (supabaseAdmin as any)
              .from("reviews")
              .select("id")
              .eq("user_id", ord.user_id)
              .eq("product_id", prod.id)
              .maybeSingle();
            if (existing?.id) {
              skipped += 1;
              continue;
            }

            const { data: u } = await supabaseAdmin.auth.admin.getUserById(ord.user_id);
            const email = u?.user?.email;
            if (!email) {
              skipped += 1;
              continue;
            }

            await sendTransactionalEmailServer({
              templateName: "product-review-request",
              recipientEmail: email,
              idempotencyKey: `product-review-invite:${ord.id}:${prod.id}`,
              templateData: {
                orderId: ord.id,
                productId: prod.id,
                productTitle: prod.title || firstItem?.product_title || "your ILWIR item",
                productSlug: prod.slug ?? null,
                customerName: ord.shipping_name || "there",
                isFreeClaim: ord.payment_mode === "free",
              },
            });
            sent += 1;
          }

          return Response.json({ ok: true, sent, skipped });
        } catch (err) {
          console.error("[product-review-reminders] failed", (err as Error).message);
          return Response.json({ ok: false, error: "review_reminders_failed" }, { status: 500 });
        }
      },
    },
  },
});
