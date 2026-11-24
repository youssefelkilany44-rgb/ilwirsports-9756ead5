/**
 * Shared wishlist alert dispatcher.
 *
 * Called from the /api/public/hooks/wishlist-alerts route to drain the
 * wishlist_alert_events queue populated by DB triggers on real state
 * changes (stock 0->>0, low stock crossing, price drop).
 *
 * Idempotency: wishlist_alert_log has UNIQUE (wishlist_id, event_key), so
 * a subscriber gets each real event at most once. sendTransactionalEmailServer
 * also uses idempotencyKey for a second layer of dedupe in email_send_log.
 *
 * Server-only — never import from client code.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { productUrl } from "@/lib/product-urls";

type Kind = "back_in_stock" | "price_drop" | "low_stock";
const TEMPLATE_BY_KIND: Record<Kind, string> = {
  back_in_stock: "wishlist-back-in-stock",
  price_drop: "wishlist-price-drop",
  low_stock: "wishlist-low-stock",
};

interface EventRow {
  id: number;
  kind: Kind;
  product_id: string;
  variant_id: string | null;
  old_value: number | null;
  new_value: number | null;
  event_key: string;
}

export interface DrainResult {
  events: number;
  sent: number;
  skipped: number;
  failed: number;
}

function formatPrice(cents: number | null | undefined, currency = "MYR") {
  if (cents == null) return "";
  return `${currency.toUpperCase()} ${(cents / 100).toFixed(2)}`;
}

export async function drainWishlistAlerts(limit = 50): Promise<DrainResult> {
  const out: DrainResult = { events: 0, sent: 0, skipped: 0, failed: 0 };
  const empty: DrainResult = { events: 0, sent: 0, skipped: 0, failed: 1 };

  let events;
  try {
    const res = await supabaseAdmin
      .from("wishlist_alert_events")
      .select("id, kind, product_id, variant_id, old_value, new_value, event_key")
      .is("processed_at", null)
      .order("created_at", { ascending: true })
      .limit(limit);
    if (res.error) throw new Error("queue_read_failed");
    events = res.data;
  } catch (err) {
    // A construction-time throw (missing service key) or DB outage must not
    // stall the whole cron queue — report an empty drain instead.
    console.error("[drainWishlistAlerts] initial fetch failed, empty drain", err);
    return empty;
  }

  const list = (events ?? []) as EventRow[];
  out.events = list.length;
  if (!list.length) return out;

  for (const ev of list) {
    try {
      // Product context (for the email)
      const { data: product, error: productError } = await supabaseAdmin
        .from("products")
        .select("id, slug, title, price_cents, currency, status, is_active, catalog_visible, archived_at, draft_of, early_access_until")
        .eq("id", ev.product_id)
        .maybeSingle();
      if (productError) throw new Error("product_read_failed");
      if (!product || product.status !== "published" || !product.is_active || !product.catalog_visible || product.archived_at || product.draft_of || (product.early_access_until && !(Date.parse(product.early_access_until) <= Date.now()))) {
        await markProcessed(ev.id);
        continue;
      }

      // Wishlist subscribers for this product (both members + guests)
      const { data: rows, error: subscriberError, count } = await supabaseAdmin
        .from("wishlists")
        .select("id, user_id, guest_email, alert_prefs, unsubscribe_token", { count: "exact" })
        .eq("product_id", ev.product_id).limit(1000);
      if (subscriberError || count == null || count !== rows?.length) throw new Error("subscriber_read_incomplete");

      const subs = (rows ?? []) as Array<{
        id: string;
        user_id: string | null;
        guest_email: string | null;
        alert_prefs: Record<string, boolean> | null;
        unsubscribe_token: string | null;
      }>;

      // Member email lookup via Supabase Auth Admin API
      const memberIds = subs.filter((s) => s.user_id).map((s) => s.user_id!) as string[];
      const emailByUser = new Map<string, string>();
      for (const uid of memberIds) {
        try {
          const { data: u, error } = await supabaseAdmin.auth.admin.getUserById(uid);
          if (error) throw new Error("member_email_read_failed");
          if (u?.user?.email) emailByUser.set(uid, u.user.email);
        } catch {
          throw new Error("member_email_read_failed");
        }
      }

      for (const sub of subs) {
        if (sub.alert_prefs?.[ev.kind] !== true || !sub.unsubscribe_token) {
          out.skipped++;
          continue;
        }
        const email = sub.user_id ? emailByUser.get(sub.user_id) : sub.guest_email;
        if (!email) {
          out.skipped++;
          continue;
        }
        // Suppression
        const { data: sup, error: suppressionError } = await supabaseAdmin
          .from("suppressed_emails")
          .select("email")
          .eq("email", email.toLowerCase())
          .maybeSingle();
        if (suppressionError) throw new Error("suppression_read_failed");
        if (sup) {
          out.skipped++;
          continue;
        }

        // Idempotency: try to claim the (wishlist, event) tuple first.
        const { error: logErr } = await supabaseAdmin.from("wishlist_alert_log").insert({
          wishlist_id: sub.id,
          product_id: ev.product_id,
          variant_id: ev.variant_id,
          alert_type: ev.kind,
          event_key: ev.event_key,
          recipient_email: email,
          status: "pending",
        });
        if (logErr && logErr.code !== "23505") throw new Error("alert_claim_failed");
        if (logErr) {
          // Unique violation → this subscriber already got this event.
          out.skipped++;
          continue;
        }

        const templateName = TEMPLATE_BY_KIND[ev.kind];
        const templateData = {
          productTitle: (product as any).title,
          productSlug: (product as any).slug,
          productUrl: productUrl((product as any).slug),
          currency: (product as any).currency ?? "MYR",
          oldPrice:
            ev.kind === "price_drop"
              ? formatPrice(ev.old_value, (product as any).currency)
              : undefined,
          newPrice:
            ev.kind === "price_drop"
              ? formatPrice(ev.new_value, (product as any).currency)
              : formatPrice((product as any).price_cents, (product as any).currency),
          stockLeft: ev.kind === "low_stock" ? ev.new_value : undefined,
          unsubscribeUrl: sub.unsubscribe_token
            ? `https://ilwirsports.app/wishlist/manage?token=${encodeURIComponent(sub.unsubscribe_token!)}`
            : "https://ilwirsports.app",
        };

        const result = await sendTransactionalEmailServer({
          templateName,
          recipientEmail: email,
          idempotencyKey: `wishlist:${ev.kind}:${sub.id}:${ev.event_key}`,
          templateData,
        });

        if (result.sent) {
          out.sent++;
          await supabaseAdmin
            .from("wishlist_alert_log")
            .update({ status: "sent" })
            .eq("wishlist_id", sub.id)
            .eq("event_key", ev.event_key);
        } else {
          out.failed++;
          await supabaseAdmin
            .from("wishlist_alert_log")
            .update({ status: "failed", error: result.reason })
            .eq("wishlist_id", sub.id)
            .eq("event_key", ev.event_key);
        }
      }

      // Analytics
      try {
        await supabaseAdmin.from("store_events").insert({
          type: "wishlist_alert",
          product_id: ev.product_id,
          metadata: { kind: ev.kind, event_key: ev.event_key, sent: out.sent },
        } as any);
      } catch {
        // store_events schema may not accept these — non-fatal
      }

      await markProcessed(ev.id);
    } catch (err) {
      out.failed++;
      // A failed read or claim is not permission to discard a pending event.
      console.error("[wishlist-alerts] event failed; retained for inspection", ev.id);
    }
  }
  return out;
}

async function markProcessed(id: number) {
  const {error} = await supabaseAdmin
    .from("wishlist_alert_events")
    .update({ processed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error("alert_event_ack_failed");
}
