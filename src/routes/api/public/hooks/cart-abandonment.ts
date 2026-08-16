/**
 * Cart abandonment recovery — 2-touch, hard-capped per cart.
 *
 * Reuses the same cron/`requireCronAuth` pattern as the session-reminder /
 * sweep-pending-orders hooks. Reuses `enqueueNotification` (the notify
 * pipeline already enforces prefs, Minimal Mode, quiet hours, daily caps,
 * dedupe, engagement-decay) for the push, and `sendTransactionalEmailServer`
 * (already suppression- and unsubscribe-aware) for the email.
 *
 * Two touches, ONCE per cart, EVER:
 *   - Idle > 1h  → 1 push:  "Your {product} is waiting."
 *   - Idle > 24h → 1 email: single-use 5% code, 48h expiry.
 *
 * The cart is only re-eligible for the email touch AFTER the push has been
 * sent. Both writes are guarded by column checks (recovery_push_sent_at IS
 * NULL / recovery_email_sent_at IS NULL) so re-runs are no-ops.
 *
 * Suggested pg_cron cadence: every 15 minutes.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enqueueNotification } from "@/lib/notify.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

const PUSH_AFTER_MIN = 60; // 1h
const EMAIL_AFTER_MIN = 60 * 24; // 24h
const CODE_VALID_HOURS = 48;
const CODE_PCT = 5;

function generateCode(): string {
  // Human-friendly 8-char code; unique per cart via DB unique constraint on discount_codes.code.
  const alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes)
    .map((b) => alpha[b % alpha.length])
    .join("");
  return `COMEBACK-${suffix}`;
}

type CartRow = {
  id: string;
  user_id: string;
  last_activity_at: string;
  recovery_push_sent_at: string | null;
  recovery_email_sent_at: string | null;
};

async function pickFeatureProduct(cartId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("cart_items")
    .select("product_variants:variant_id(products:product_id(title))")
    .eq("cart_id", cartId)
    .limit(1);
  const title = (data?.[0] as any)?.product_variants?.products?.title;
  return typeof title === "string" && title ? title : "your ILWIR pick";
}

async function handler({ request }: { request: Request }) {
  const unauth = await requireCronAuth(request);
  if (unauth) return unauth;

  const now = Date.now();
  const pushCutoff = new Date(now - PUSH_AFTER_MIN * 60 * 1000).toISOString();
  const emailCutoff = new Date(now - EMAIL_AFTER_MIN * 60 * 1000).toISOString();

  // Carts that still hold items — only those are worth recovering.
  const { data: rawCarts } = await supabaseAdmin
    .from("carts")
    .select("id, user_id, last_activity_at, recovery_push_sent_at, recovery_email_sent_at")
    .lt("last_activity_at", pushCutoff)
    .or("recovery_push_sent_at.is.null,recovery_email_sent_at.is.null")
    .limit(200);

  let pushes = 0;
  let emails = 0;
  let skipped = 0;

  for (const cart of (rawCarts ?? []) as CartRow[]) {
    // Confirm the cart actually has items.
    const { count } = await supabaseAdmin
      .from("cart_items")
      .select("id", { count: "exact", head: true })
      .eq("cart_id", cart.id);
    if ((count ?? 0) === 0) {
      skipped++;
      continue;
    }

    // === Touch 1: push (idle > 1h, never sent) ===
    if (!cart.recovery_push_sent_at) {
      const productLabel = await pickFeatureProduct(cart.id);
      const res = await enqueueNotification({
        userId: cart.user_id,
        category: "system",
        type: "cart_recovery_push",
        title: "Your kit is waiting",
        body: `${productLabel} is still in your cart.`,
        link: "/cart",
        dedupKey: `cart-recovery-push:${cart.id}`,
        priority: 4,
      });
      // Hard-cap regardless of pref outcome — one attempt EVER per cart.
      await supabaseAdmin
        .from("carts")
        .update({ recovery_push_sent_at: new Date().toISOString() })
        .eq("id", cart.id)
        .is("recovery_push_sent_at", null);
      await supabaseAdmin
        .from("notification_history")
        .insert({
          user_id: cart.user_id,
          category: "system",
          title: "Cart recovery push",
          body: res.sent ? "queued" : `skipped:${(res as any).reason ?? "unknown"}`,
          url: `/cart`,
          metadata: { cart_id: cart.id },
        } as any)
        .then(
          () => {},
          () => {},
        );
      if (res.sent) pushes++;
      continue; // never both touches in the same run
    }

    // === Touch 2: email (idle > 24h, push already sent, email not sent) ===
    if (cart.last_activity_at >= emailCutoff) continue;
    if (cart.recovery_email_sent_at) continue;

    // Resolve email.
    const { data: user } = await supabaseAdmin.auth.admin.getUserById(cart.user_id);
    const email = user.user?.email;
    if (!email) {
      skipped++;
      continue;
    }

    // Mint a single-use cart-scoped code.
    const code = generateCode();
    const expiresAt = new Date(now + CODE_VALID_HOURS * 60 * 60 * 1000).toISOString();
    await supabaseAdmin
      .from("discount_codes")
      .insert({
        code,
        kind: "percent",
        value: CODE_PCT,
        max_uses: 1,
        ends_at: expiresAt,
        status: "active",
        notes: `cart_recovery:${cart.id}`,
      } as any)
      .then(
        () => {},
        () => {},
      );
    await supabaseAdmin.from("carts").update({ recovery_code: code }).eq("id", cart.id);

    const productLabel = await pickFeatureProduct(cart.id);
    const send = await sendTransactionalEmailServer({
      templateName: "cart-recovery",
      recipientEmail: email,
      idempotencyKey: `cart-recovery-email:${cart.id}`,
      templateData: {
        productTitle: productLabel,
        cartUrl: "https://ilwirsports.app/cart",
        discountCode: code,
        discountPct: CODE_PCT,
        expiryHours: CODE_VALID_HOURS,
        unsubscribeUrl: "https://ilwirsports.app/account/notifications",
      },
    });
    await supabaseAdmin
      .from("carts")
      .update({ recovery_email_sent_at: new Date().toISOString() })
      .eq("id", cart.id)
      .is("recovery_email_sent_at", null);
    await supabaseAdmin
      .from("notification_history")
      .insert({
        user_id: cart.user_id,
        category: "system",
        title: "Cart recovery email",
        body: send.sent
          ? `sent:${(send as any).messageId ?? ""}`
          : `skipped:${(send as any).reason ?? "unknown"}`,
        url: `/cart`,
        metadata: { cart_id: cart.id, code },
      } as any)
      .then(
        () => {},
        () => {},
      );
    if (send.sent) emails++;
  }

  return Response.json({
    ok: true,
    scanned: rawCarts?.length ?? 0,
    pushes,
    emails,
    skipped,
  });
}

export const Route = createFileRoute("/api/public/hooks/cart-abandonment")({
  server: { handlers: { POST: handler, GET: handler } },
});
