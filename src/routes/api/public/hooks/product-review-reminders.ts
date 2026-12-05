/**
 * Hourly post-purchase / post-claim product review reminder hook (R2).
 *
 * Sends idempotent `product-review-request` emails to verified signed-in buyers
 * and free claimants who have not yet reviewed the product:
 *   - digital / free fulfilment: 4h-96h after the order was placed (paid);
 *   - physical products: 20h-96h after DELIVERY (delivered_at), never before.
 *
 * R2 (owner spec 2026-12-06): the email is product-generic with a tappable
 * star row deep-linking to the review page with the rating preselected, and
 * it surfaces the recipient's EXISTING unused free-reward code (the 14-day
 * reminder mechanic) plus the +10 XP review reward. No new discount mechanic.
 *
 * Auth: requires the cron_secret bearer (same as wishlist-alerts).
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { fetchRewardShowcase } from "@/lib/store/reward-showcase.server";

const HOUR = 60 * 60 * 1000;

export const Route = createFileRoute("/api/public/hooks/product-review-reminders")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const unauth = await requireCronAuth(ctx.request);
        if (unauth) return unauth;

        const now = Date.now();
        // Wide DB bound only; the per-order timing rule runs in JS below.
        const scanAfter = new Date(now - 30 * 24 * HOUR).toISOString();

        try {
          const { data: orders, error } = await (supabaseAdmin as any)
            .from("orders")
            .select(
              "id, user_id, status, payment_mode, shipping_name, created_at, delivered_at, order_items(product_title, product_variants:variant_id(product_id, products:product_id(id, title, slug, product_kind, delivery_method)))",
            )
            .not("user_id", "is", null)
            .in("status", ["paid", "delivered"])
            .or("payment_mode.is.null,payment_mode.neq.sandbox")
            .gte("created_at", scanAfter)
            .limit(40);

          if (error) {
            return Response.json({ ok: false, error: "orders_read_failed" }, { status: 500 });
          }

          // Unused free-reward grants for the candidate recipients: a grant is
          // unused while it is unexpired and the holder has no blocking paid
          // order (the same rule as the 14-day reminder loop).
          const userIds = [...new Set(((orders ?? []) as any[]).map((o) => o.user_id).filter(Boolean))];
          const rewardByUser = new Map<string, { percent: number; code: string; expiresAt: string }>();
          if (userIds.length > 0) {
            const { data: grants } = await (supabaseAdmin as any)
              .from("commerce_free_reward_grants")
              .select("user_id, percent, code, expires_at")
              .in("user_id", userIds)
              .gt("expires_at", new Date(now).toISOString());
            const { data: blocking } = await (supabaseAdmin as any)
              .from("commerce_welcome_blocking_orders_v1")
              .select("user_id")
              .in("user_id", userIds);
            const blocked = new Set(((blocking ?? []) as any[]).map((b) => b.user_id));
            for (const g of (grants ?? []) as any[]) {
              if (g?.user_id && g?.code && !blocked.has(g.user_id)) {
                rewardByUser.set(g.user_id, {
                  percent: Number(g.percent) || 0,
                  code: String(g.code),
                  expiresAt: String(g.expires_at),
                });
              }
            }
          }

          // "Popular right now" rail: the reward showcase query, strictly
          // decorative — a catalog read failure yields an empty rail.
          const showcase = await fetchRewardShowcase(3);
          const topProducts = showcase.featured.map((p) => ({ name: p.name, slug: p.slug }));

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
            // Per-order timing: physical waits for delivery, digital/free waits
            // a few hours after payment. One email per order, ever (idempotency
            // key), so a late run does not re-mail.
            const fulfilledAt = isInstant
              ? Date.parse(ord.created_at)
              : ord.delivered_at
                ? Date.parse(ord.delivered_at)
                : NaN;
            if (!Number.isFinite(fulfilledAt)) {
              skipped += 1;
              continue;
            }
            const age = now - fulfilledAt;
            const minAge = isInstant ? 4 * HOUR : 20 * HOUR;
            if (age < minAge || age > 96 * HOUR) {
              skipped += 1;
              continue;
            }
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
                isDigital: isInstant,
                reward: rewardByUser.get(ord.user_id) ?? null,
                topProducts,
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
