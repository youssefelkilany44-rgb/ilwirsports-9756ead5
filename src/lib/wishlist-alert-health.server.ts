import { z } from "zod";
import { promotionRpc } from "@/lib/email/forward-promotion-db.server";
const count = z.number().int().nonnegative().safe();
export const wishlistAlertHealthReceiptSchema = z.object({
  enabled: z.boolean(),
  totalSaves: count,
  guestEmails: count,
  confirmedItemPreferences: count,
  alertsByType: z.object({ back_in_stock: count, price_drop: count, low_stock: count }),
  legacySentUnverified: count,
  alertsFailed: count,
  alertsAmbiguous: count,
  stuckEvents: count,
  queueCounts: z.record(z.string(), count),
  topProducts: z
    .array(z.object({ id: z.string(), title: z.string(), slug: z.string(), count }))
    .max(10),
  recentEvents: z
    .array(
      z.object({
        id: z.string(),
        kind: z.string(),
        product_id: z.string(),
        variant_id: z.string().nullable(),
        old_value: z.number().nullable(),
        new_value: z.number().nullable(),
        event_key: z.string(),
        created_at: z.string(),
        processed_at: z.string().nullable(),
        delivery_state: z.string(),
        delivery_accepted: count,
        delivery_skipped: count,
        delivery_ambiguous: count,
        delivery_failures: count,
        delivery_next_at: z.string(),
        delivery_error: z.string().nullable(),
      }),
    )
    .max(25),
  recentLogs: z
    .array(
      z.object({
        id: z.string(),
        product_id: z.string(),
        alert_type: z.string(),
        event_key: z.string(),
        status: z.string(),
        sent_at: z.string(),
        has_provider_receipt: z.boolean(),
        error: z.string().nullable(),
      }),
    )
    .max(25),
  basis: z.literal("provider_acceptance_not_inbox_delivery"),
  inbox_delivered: z.null(),
});
export const wishlistAlertHealthSchema = wishlistAlertHealthReceiptSchema.extend({
  activation: z.enum(["enabled", "disabled"]),
});
export async function readWishlistAlertHealth() {
  const r = await promotionRpc("omni_wishlist_alert_health", {});
  if (r.error || !r.data) throw new Error("wishlist_alert_health_unavailable");
  const parsed = wishlistAlertHealthReceiptSchema.parse(r.data);
  return wishlistAlertHealthSchema.parse({
    ...parsed,
    activation:
      parsed.enabled && process.env.ILWIR_OMNI_WISHLIST_ALERTS_ENABLED === "1"
        ? ("enabled" as const)
        : ("disabled" as const),
  });
}
