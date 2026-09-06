/**
 * Public (no-auth) guest checkout server functions.
 *
 * Flow:
 *  1. `createGuestOrder` — a logged-out visitor submits email + shipping +
 *     line items. Server validates variants, computes totals, and inserts a
 *     row into `orders` with `user_id = NULL`, `guest_email`, and a random
 *     `guest_token`. Returns { id, guest_token }.
 *  2. `startHitpayGuestCheckout` — creates the HitPay payment request for a
 *     guest order (verified by order_id + guest_token).
 *  3. `getOrderByToken` — the /checkout/success page reads the order + items
 *     for the receipt without requiring a session.
 *
 * The HitPay webhook (see `api.public.webhooks.hitpay.ts`) is what actually
 * turns the guest into an account (stealth create-or-link on `paid`).
 * A guest NEVER gets an authenticated session just by typing an email.
 */
import { createServerFn } from "@tanstack/react-start";
import { assertHitpayReady, hitpayPaymentRequestsUrl, resolveHitpayMode } from "@/lib/hitpay-mode";
import { stampOrderPaymentMode } from "@/lib/payment-mode";
import { paymentLedgerMode, recordPendingPayment } from "@/lib/payments-record.server";
import { resolveShippingRegion } from "@/lib/store-shipping";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";
function resolveAppOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  const ok = (o?: string | null) => {
    if (!o) return false;
    try {
      const h = new URL(o).hostname;
      if (h.startsWith("id-preview--")) return false;
      if (h === "localhost" || h === "127.0.0.1") return false;
      return true;
    } catch {
      return false;
    }
  };
  if (ok(configured)) return configured!.replace(/\/$/, "");
  try {
    const u = getRequest()?.url;
    const reqOrigin = u ? new URL(u).origin : null;
    if (ok(reqOrigin)) return reqOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

const LineSchema = z.object({
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(20),
});

const GuestOrderSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(30),
  shipping_address: z.string().trim().min(5).max(500),
  shipping_city: z.string().trim().min(2).max(120),
  shipping_postcode: z.string().trim().min(3).max(20),
  shipping_country: z.string().trim().min(2).max(80).default("Malaysia"),
  notes: z.string().max(500).optional().nullable(),
  reward_code: z.string().trim().min(2).max(40).optional().nullable(),
  items: z.array(LineSchema).min(1).max(20),
});

const GuestRewardSchema = z.object({
  code: z.string().trim().min(2).max(40),
  items: z.array(LineSchema).min(1).max(20),
  currency: z.string().trim().max(10).optional().default("MYR"),
});

/**
 * Guest-side promo validation.
 *
 * The signed-in checkout calls `validateRewardCode`, which is behind
 * requireSupabaseAuth and resolves XP-level rewards against the caller's
 * `reward_unlocks` row. A guest has no user, so that function is unusable here —
 * which is why the guest checkout shipped with no promo input at all and
 * amount/free-shipping codes could not be redeemed without an account.
 *
 * This resolves ONLY admin-issued `discount_codes` via the shared
 * `resolveDiscountCode`, which takes no userId and already re-checks
 * status/window/usage/min-subtotal server-side. No new discount logic is
 * introduced here, and XP-level rewards stay account-only by construction.
 *
 * The subtotal is recomputed from the submitted lines rather than trusted from
 * the client, so a min-subtotal threshold cannot be bypassed by posting a
 * larger number.
 */
export const validateGuestRewardCode = createServerFn({ method: "POST" })
  .inputValidator((d: z.infer<typeof GuestRewardSchema>) => GuestRewardSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveDiscountCode } = await import("@/lib/orders.functions");

    const variantIds = Array.from(new Set(data.items.map((i) => i.variant_id)));
    const { data: variants } = await supabaseAdmin
      .from("product_variants")
      .select("id, price_cents, products:product_id(price_cents)")
      .in("id", variantIds);
    const priceById = new Map(
      (variants ?? []).map((v: any) => [v.id, v.price_cents ?? v.products?.price_cents ?? 0]),
    );
    const subtotal = data.items.reduce(
      (sum, line) => sum + (priceById.get(line.variant_id) ?? 0) * line.quantity,
      0,
    );

    const res = await resolveDiscountCode(data.code, subtotal, data.currency);
    if (res.ok) {
      return {
        valid: true as const,
        code: res.reward.code,
        percent: res.reward.percent,
        amountCents: res.reward.amountCents ?? 0,
        freeShipping: res.reward.freeShipping ?? false,
        label: res.reward.label,
      };
    }
    return {
      valid: false as const,
      reason: res.reason,
      message: res.message,
      code: data.code.trim().toUpperCase(),
    };
  });

export const createGuestOrder = createServerFn({ method: "POST" })
  .inputValidator((d: z.infer<typeof GuestOrderSchema>) => GuestOrderSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Load variants (validates existence + stock + price + currency)
    const variantIds = Array.from(new Set(data.items.map((i) => i.variant_id)));
    const { data: variants, error: vErr } = await supabaseAdmin
      .from("product_variants")
      .select(
        "id, stock, reserved, price_cents, size, color, products:product_id(id, slug, title, price_cents, currency, preorder, early_access_until, is_active), product_packages:package_id(code, title, included_items, campaign_eligible)",
      )
      .in("id", variantIds);
    if (vErr) throw new Error(vErr.message);
    if (!variants || variants.length !== variantIds.length) {
      throw new Error("One or more items are no longer available.");
    }

    const vById = new Map<string, any>();
    for (const v of variants as any[]) vById.set(v.id, v);

    // Block early-access items for guests entirely (members-only window).
    for (const v of variants as any[]) {
      const p = v.products;
      if (!p?.is_active) throw new Error("One or more items are no longer available.");
      const eau = p.early_access_until as string | null | undefined;
      if (eau && new Date(eau).getTime() > Date.now()) {
        throw new Error(
          `${p.title ?? "This item"} is in members-only early access. Sign in with an ILWIR+ account to buy now.`,
        );
      }
    }

    // Stock + totals
    let subtotal = 0;
    for (const line of data.items) {
      const v = vById.get(line.variant_id);
      const avail = (v.stock ?? 0) - (v.reserved ?? 0);
      const preorder = v.products?.preorder === true;
      if (v.products?.slug === "ilwir-obsidian-energy" && !v.product_packages) {
        throw new Error("This kit option is no longer available. Choose a current package.");
      }
      if (!preorder && avail <= 0) {
        throw new Error(`Out of stock: ${v.products?.title ?? "Item"}.`);
      }
      if (!preorder && line.quantity > avail) {
        throw new Error(`Only ${avail} left for ${v.products?.title ?? "item"}.`);
      }
      const unit = v.price_cents ?? v.products?.price_cents ?? 0;
      subtotal += unit * line.quantity;
    }

    // Shipping
    // Shipping: country-aware rate lookup (MY, SG, BN, TH, ID, INTL fallback).
    const country = resolveShippingRegion(data.shipping_country);
    const { data: rates } = await supabaseAdmin.from("shipping_rates").select("*");
    const rate =
      (rates ?? []).find((r: any) => r.region === country) ??
      (rates ?? []).find((r: any) => r.region === "MY");
    const freeAbove = rate?.free_above_cents ?? null;
    const shipping = freeAbove != null && subtotal >= freeAbove ? 0 : (rate?.rate_cents ?? 0);
    const total = subtotal + shipping;

    // Re-resolve the promo server-side. The client sends only the code string;
    // the value, kind and eligibility are decided here so a crafted request
    // cannot invent a discount. Mirrors the signed-in path, which populates the
    // reward columns up-front so orders_recompute_totals applies them when the
    // item rows land. An unusable code fails the checkout loudly rather than
    // silently dropping a discount the customer was shown.
    const currency = (variants[0] as any).products?.currency ?? "MYR";
    let rewardCode: string | null = null;
    let discountCodeId: string | null = null;
    let rewardPercent = 0;
    let rewardAmountCents = 0;
    let rewardFreeShipping = false;
    if (data.reward_code) {
      const { resolveDiscountCode } = await import("@/lib/orders.functions");
      const res = await resolveDiscountCode(data.reward_code, subtotal, currency);
      if (!res.ok) throw new Error(res.message);
      rewardCode = res.reward.code;
      discountCodeId = res.discountCodeId;
      rewardPercent = res.reward.percent ?? 0;
      rewardAmountCents = res.reward.amountCents ?? 0;
      rewardFreeShipping = res.reward.freeShipping ?? false;
    }
    // Volume tier discount. This path had NONE - `computeVolumeDiscount` did
    // not appear in this file at all - while the cart UI computes and displays
    // it from `store_volume_tiers`, whose read policy is `USING (active = true)`
    // with no role restriction and is therefore readable by anon. So a guest
    // saw "-10%" and the order was written at full price. Harmless while the
    // table was empty; the moment a live tier was seeded it became a real
    // overcharge. Resolved here, before the insert, so it lands in one write
    // rather than a follow-up update that can fail on its own.
    const volumeLines = Array.from(
      data.items.reduce((acc, line) => {
        const v = vById.get(line.variant_id);
        const productId = v?.products?.id as string | undefined;
        if (!productId) return acc;
        const unit = v.price_cents ?? v.products?.price_cents ?? 0;
        const prev = acc.get(productId) ?? {
          product_id: productId,
          product_title: (v.products?.title as string | null) ?? null,
          quantity: 0,
          line_cents: 0,
        };
        prev.quantity += line.quantity;
        prev.line_cents += unit * line.quantity;
        acc.set(productId, prev);
        return acc;
      }, new Map<string, { product_id: string; product_title: string | null; quantity: number; line_cents: number }>()),
    ).map(([, v]) => v);

    const { resolveVolumeDiscount } = await import("@/lib/store-volume.server");
    const volume = await resolveVolumeDiscount(volumeLines);
    const volumeDiscount = volume.discountCents;

    const guestToken = crypto.randomUUID();
    const guestExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: null,
        status: "pending",
        subtotal_cents: subtotal,
        shipping_cents: shipping,
        // The item-level trigger recomputes this from order_items minus the
        // discount columns, so these two values are transient. They are still
        // written consistently, so the row is never briefly readable at a total
        // the customer was not shown.
        total_cents: total - volumeDiscount,
        ...(volumeDiscount > 0 ? { volume_discount_cents: volumeDiscount } : {}),
        currency,
        shipping_name: data.shipping_name,
        shipping_phone: data.shipping_phone,
        shipping_address: data.shipping_address,
        shipping_city: data.shipping_city,
        shipping_postcode: data.shipping_postcode,
        shipping_country: country,
        notes: data.notes ?? null,
        guest_email: data.email,
        guest_token: guestToken,
        guest_expires_at: guestExpires,
        reward_code: rewardCode,
        // FK to the admin discount_codes row, so orders_release_discount can
        // give the use back if this order is later abandoned or cancelled.
        ...(discountCodeId ? { discount_code_id: discountCodeId } : {}),
        reward_percent: rewardPercent,
        // Deploy-order safety, same as the signed-in path: only reference the
        // amount / free-shipping columns when such a code is actually applied,
        // since they arrive with migration 20260818160000.
        ...(rewardAmountCents > 0 ? { reward_amount_cents: rewardAmountCents } : {}),
        ...(rewardFreeShipping ? { reward_free_shipping: true } : {}),
      } as any)
      .select("id")
      .single();
    if (oErr) throw new Error(oErr.message);

    // Record whether this is real money or a sandbox test, so the admin can
    // tell a customer order from a QA one. Best-effort: never blocks checkout.
    await stampOrderPaymentMode(supabaseAdmin, order.id);

    const rows = data.items.map((line) => {
      const v = vById.get(line.variant_id);
      return {
        order_id: order.id,
        variant_id: line.variant_id,
        quantity: line.quantity,
        unit_price_cents: v.price_cents ?? v.products?.price_cents ?? 0,
        product_title: v.products?.title ?? "",
        variant_label:
          [v.product_packages?.title, v.size, v.color].filter(Boolean).join(" / ") || null,
        package_snapshot: v.product_packages
          ? {
              code: v.product_packages.code,
              title: v.product_packages.title,
              included_items: v.product_packages.included_items,
              campaign_eligible: v.product_packages.campaign_eligible,
            }
          : null,
      };
    });
    // package_snapshot exists in the launch migration; generated DB types lag that column.
    const { error: iErr } = await supabaseAdmin.from("order_items").insert(rows as never);
    if (iErr) throw new Error(iErr.message);

    // Atomic stock reservation (specs/store-inventory-reservation). Same race-safe
    // hold as the member path; runs as service_role here (trusted). On failure the
    // pending guest order is compensated away (order_items cascade).
    {
      const { error: reserveErr } = await supabaseAdmin.rpc("reserve_order_stock", {
        _order_id: order.id,
      });
      if (reserveErr) {
        // T302: Do NOT delete the pending order — that destroys the audit evidence and cart.
        // Update order status to 'failed' to preserve diagnostic history.
        await supabaseAdmin
          .from("orders")
          .update({
            status: "failed",
            notes: `Reservation failed: ${reserveErr.message}`,
          } as any)
          .eq("id", order.id);
        const soldOut = /INSUFFICIENT_STOCK/i.test(reserveErr.message);
        throw new Error(
          soldOut
            ? "Sorry — an item just sold out while you were checking out. Please review your cart and try again."
            : reserveErr.message,
        );
      }
    }

    // Money-path funnel (best-effort)
    try {
      const { recordStoreEvent } = await import("@/lib/store-events.server");
      await recordStoreEvent({
        event: "checkout_start",
        order_id: order.id,
        user_id: null,
        amount_cents: total,
        currency,
        mode: paymentLedgerMode(),
        event_id: order.id,
      });
    } catch {}

    return { id: order.id as string, guest_token: guestToken, total_cents: total, currency };
  });

export const startHitpayGuestCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: { order_id: string; guest_token: string }) =>
    z.object({ order_id: z.string().uuid(), guest_token: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("id", data.order_id)
      .eq("guest_token", data.guest_token)
      .maybeSingle();
    if (!order) throw new Error("Order not found");

    const mode = resolveHitpayMode();
    const { apiKey, salt } = assertHitpayReady(mode);
    void salt; // verification-side secret; not sent on the create call

    const base = hitpayPaymentRequestsUrl(mode);
    const origin = resolveAppOrigin();

    const body = new URLSearchParams({
      amount: ((order as any).total_cents / 100).toFixed(2),
      currency: (order as any).currency || "MYR",
      reference_number: (order as any).id,
      redirect_url: `${origin}/checkout/success?order_id=${(order as any).id}&token=${data.guest_token}`,
      webhook: `${origin}/api/public/webhooks/hitpay`,
      name: (order as any).shipping_name || "ILWIR Guest Order",
      email: ((order as any).guest_email ?? "").trim().toLowerCase(),
      phone: (order as any).shipping_phone || "",
    });

    const res = await fetch(base, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-BUSINESS-API-KEY": apiKey,
        "X-Requested-With": "XMLHttpRequest",
      },
      body,
    });
    const json: any = await res.json();
    if (!res.ok) throw new Error(json?.message || "Failed to start payment");

    await recordPendingPayment({
      orderId: (order as any).id,
      userId: null,
      provider: "hitpay",
      providerRef: json.id,
      amountCents: (order as any).total_cents,
      currency: (order as any).currency,
    });

    return {
      url: json.url as string,
      id: json.id as string,
      payment_request_id: json.id as string,
      order_id: (order as any).id as string,
      mode,
    };
  });

/** Public receipt read — the guest confirmation page uses this. */
export const getOrderByToken = createServerFn({ method: "GET" })
  .inputValidator((d: { order_id: string; token: string }) =>
    z.object({ order_id: z.string().uuid(), token: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        // payment_mode ships in migration 20260828120000 (applied): a sandbox
        // order must be able to say so on the receipt the customer reads.
        "id, status, payment_mode, subtotal_cents, shipping_cents, total_cents, currency, guest_email, guest_expires_at, shipping_name, shipping_city, shipping_country, created_at, order_items(id, quantity, product_title, variant_label, unit_price_cents)",
      )
      .eq("id", data.order_id)
      .eq("guest_token", data.token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) throw new Error("Order not found");
    if (
      (order as any).guest_expires_at &&
      new Date((order as any).guest_expires_at).getTime() < Date.now()
    ) {
      throw new Error("This receipt link has expired.");
    }
    return order;
  });

/**
 * Resend the guest sign-in magic link. Verified by order_id + guest_token
 * (never by raw email, to prevent enumeration). Throttled to 1 send / 60s
 * per email via email_send_log.
 */
export const resendGuestSignInLink = createServerFn({ method: "POST" })
  .inputValidator((d: { order_id: string; token: string }) =>
    z.object({ order_id: z.string().uuid(), token: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, guest_email, guest_expires_at, shipping_name, status")
      .eq("id", data.order_id)
      .eq("guest_token", data.token)
      .maybeSingle();
    if (!order || !(order as any).guest_email) throw new Error("Order not found");
    if (
      (order as any).guest_expires_at &&
      new Date((order as any).guest_expires_at).getTime() < Date.now()
    ) {
      throw new Error("This receipt link has expired.");
    }
    const email = String((order as any).guest_email)
      .trim()
      .toLowerCase();

    // Throttle: reject if a guest-welcome email went to this address within 60s.
    const since = new Date(Date.now() - 60_000).toISOString();
    const { data: recent } = await supabaseAdmin
      .from("email_send_log")
      .select("id, created_at")
      .eq("recipient_email", email)
      .eq("template_name", "guest-welcome")
      .gte("created_at", since)
      .limit(1);
    if (recent && recent.length > 0) {
      throw new Error("Please wait a minute before requesting another email.");
    }

    const { handleGuestResendLink } = await import("@/lib/guest-account.server");
    await handleGuestResendLink({ email, shippingName: (order as any).shipping_name ?? null });
    return { ok: true };
  });
