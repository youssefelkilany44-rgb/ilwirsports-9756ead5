import { createServerFn } from "@tanstack/react-start";

/**
 * The store bills in one currency. `orders.currency` is NOT NULL DEFAULT 'MYR'
 * in the schema and the checkout input carries no currency field, so this is
 * the single source both the client caller and the server resolver read.
 */
export const STORE_CURRENCY = "MYR";
import { assertHitpayReady, hitpayPaymentRequestsUrl, resolveHitpayMode } from "@/lib/hitpay-mode";
import { paymentLedgerMode, recordPendingPayment } from "@/lib/payments-record.server";
import { persistVolumeDiscount } from "@/lib/store-volume.server";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveShippingRegion } from "@/lib/store-shipping";
import { hasPerk } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { stampOrderPaymentMode } from "@/lib/payment-mode";

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";
function resolveAppOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  const isOk = (o?: string | null) => {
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
  if (isOk(configured)) return configured!.replace(/\/$/, "");
  try {
    const u = getRequest()?.url;
    const reqOrigin = u ? new URL(u).origin : null;
    if (isOk(reqOrigin)) return reqOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

export const getReceiptUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; ext?: string }) =>
    z
      .object({
        order_id: z.string().uuid(),
        ext: z
          .string()
          .regex(/^(png|jpe?g|heic|heif)$/i)
          .default("jpg"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: order } = await supabase
      .from("orders")
      .select("id, user_id")
      .eq("id", data.order_id)
      .maybeSingle();
    if (!order || order.user_id !== userId) throw new Error("Order not found");

    const path = `${userId}/${order.id}-${Date.now()}.${data.ext.toLowerCase()}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("manual-payments")
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { signedUrl: signed.signedUrl, path: signed.path, token: signed.token };
  });

export const getDuitnowQrPublicUrl = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = supabaseAdmin.storage.from("store-assets").getPublicUrl("duitnow-qr.png");
  return { url: data.publicUrl ? `${data.publicUrl}?v=${Date.now()}` : null };
});

type RewardDef = (typeof REWARDS_CATALOG)[number];
// Structural shape returned to callers — an XP-unlocked reward and an
// admin-issued discount code both resolve to the same percent-off contract,
// so the existing `reward_percent` order column + totals trigger apply either
// with zero extra plumbing.
type ResolvedReward = {
  code: string;
  percent: number;
  label: string;
  level: number;
  // Fixed-amount (cents off the post-percentage product subtotal) and
  // free-shipping promo codes. `percent` stays 0 for these so the two discount
  // axes never double-count. Absent on XP-level rewards (percent-only).
  amountCents?: number;
  freeShipping?: boolean;
};

/** Sum of the current user's cart lines in cents (for min-subtotal gating). */
async function cartSubtotalCents(supabase: any, userId: string): Promise<number> {
  const { data: cart } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!cart?.id) return 0;
  const { data: items } = await supabase
    .from("cart_items")
    .select("quantity, product_variants:variant_id(price_cents, products:product_id(price_cents))")
    .eq("cart_id", cart.id);
  return ((items ?? []) as any[]).reduce(
    (a, it) =>
      a +
      (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) *
        (it.quantity ?? 0),
    0,
  );
}

/**
 * Fallback resolver for admin-issued discount codes (the `discount_codes`
 * table populated by VIP grants + level rewards). Percent codes ride the
 * `reward_percent` path; fixed `amount` codes ride `reward_amount_cents` and
 * `free_shipping` codes ride `reward_free_shipping` — all applied by the
 * orders totals trigger (see migration 20260818_amount_freeship_promo).
 * `xp_redeem` and any future kind are reported honestly as not-yet-redeemable
 * rather than failing as "unknown".
 *
 * READ VIA service_role (`supabaseAdmin`): migration 20260629152448 deliberately
 * DROPPED the authenticated SELECT policy on `discount_codes` (anti-enumeration —
 * users must not be able to list active codes). So a user-scoped client can no
 * longer read the row, which made EVERY promo return "not recognised". We instead
 * look up ONLY the exact code the user typed, server-side, and re-check
 * status='published' + window + usage + min-subtotal here — so the security
 * intent (no client-side enumeration) holds while redemption works again.
 */
/**
 * Exported for the guest checkout path. This resolver takes no userId and reads
 * only admin-issued `discount_codes` through supabaseAdmin, so it is safe for a
 * logged-out caller — unlike resolveRewardCode, which additionally resolves
 * XP-level rewards tied to a specific user. Guests are eligible for admin codes
 * only; that is the whole difference between the two paths.
 */
export async function resolveDiscountCode(
  rawCode: string,
  subtotalCents?: number,
  currency?: string,
): Promise<
  | { ok: true; reward: ResolvedReward; discountCodeId: string }
  | { ok: false; reason: "unknown" | "expired" | "locked"; message: string }
> {
  const code = rawCode.trim().toUpperCase();
  const { data: dc } = await supabaseAdmin
    .from("discount_codes")
    .select("id, code, kind, value, starts_at, ends_at, max_uses, used_count, min_subtotal_cents, status, notes")
    .ilike("code", code)
    .eq("status", "published")
    .maybeSingle();
  if (!dc) return { ok: false, reason: "unknown", message: `Code ${code} is not recognised.` };

  const now = Date.now();
  if (dc.starts_at && new Date(dc.starts_at).getTime() > now)
    return { ok: false, reason: "locked", message: "This code isn't active yet." };
  if (dc.ends_at && new Date(dc.ends_at).getTime() <= now)
    return { ok: false, reason: "expired", message: "This code has expired." };
  if (dc.max_uses != null && (dc.used_count ?? 0) >= dc.max_uses)
    return { ok: false, reason: "expired", message: "This code has reached its usage limit." };

  const targetCurrency = (currency ?? "MYR").trim().toUpperCase();
  const codeCurrency = (
    (dc as any).currency ||
    dc.notes?.match(/(?:currency|curr)[:=]\s*([a-zA-Z]{3})/i)?.[1]
  )?.trim()?.toUpperCase();

  if (codeCurrency && targetCurrency && codeCurrency !== targetCurrency) {
    return {
      ok: false,
      reason: "locked",
      message: `Code ${dc.code} is valid only in ${codeCurrency}.`,
    };
  }
  if (
    typeof subtotalCents === "number" &&
    (dc.min_subtotal_cents ?? 0) > 0 &&
    subtotalCents < dc.min_subtotal_cents
  ) {
    return {
      ok: false,
      reason: "locked",
      message: `Add ${(dc.min_subtotal_cents / 100).toFixed(2)} min subtotal to use ${dc.code}.`,
    };
  }
  const label = "Promo code";
  if (dc.kind === "percent") {
    const percent = Math.max(0, Math.min(100, Number(dc.value) || 0));
    if (percent <= 0)
      return { ok: false, reason: "unknown", message: `Code ${dc.code} has no value.` };
    return { ok: true, discountCodeId: dc.id, reward: { code: dc.code, percent, label, level: 0 } };
  }
  if (dc.kind === "amount") {
    // `value` holds the fixed discount in CENTS for amount codes.
    const amountCents = Math.max(0, Math.round(Number(dc.value) || 0));
    if (amountCents <= 0)
      return { ok: false, reason: "unknown", message: `Code ${dc.code} has no value.` };
    return {
      ok: true,
      discountCodeId: dc.id,
      reward: { code: dc.code, percent: 0, label, level: 0, amountCents },
    };
  }
  if (dc.kind === "free_shipping") {
    return {
      ok: true,
      discountCodeId: dc.id,
      reward: { code: dc.code, percent: 0, label, level: 0, freeShipping: true },
    };
  }
  // xp_redeem (or any future kind) is not a checkout money discount.
  return {
    ok: false,
    reason: "locked",
    message: "This promo type isn't redeemable at checkout yet.",
  };
}

async function resolveRewardCode(
  supabase: any,
  userId: string,
  rawCode: string,
  subtotalCents?: number,
  currency?: string,
): Promise<
  | { ok: true; reward: ResolvedReward; discountCodeId?: string }
  | { ok: false; reason: "unknown" | "expired" | "locked"; message: string; reward?: ResolvedReward }
> {
  const code = rawCode.trim().toUpperCase();
  const def = REWARDS_CATALOG.find((r) => r.code === code);
  // Not an XP-level reward → try the admin-issued discount_codes table.
  // return resolveDiscountCode(rawCode, subtotalCents);
  if (!def) return resolveDiscountCode(rawCode, subtotalCents, currency);

  const { data: unlock } = await supabase
    .from("reward_unlocks")
    .select("reward_code, expires_at")
    .eq("user_id", userId)
    .eq("reward_code", def.code)
    .maybeSingle();

  if (!unlock) {
    return {
      ok: false,
      reason: "locked",
      message: `Reach Level ${def.level} to unlock ${def.code}.`,
      reward: def,
    };
  }
  if (unlock.expires_at && new Date(unlock.expires_at).getTime() <= Date.now()) {
    return {
      ok: false,
      reason: "expired",
      message: "This reward expired — keep playing to unlock it again.",
      reward: def,
    };
  }
  return { ok: true, reward: def };
}

export const validateRewardCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().trim().min(2).max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const subtotal = await cartSubtotalCents(supabase, userId);
    const res = await resolveRewardCode(supabase, userId, data.code, subtotal);
    if (res.ok) {
      return {
        valid: true as const,
        code: res.reward.code,
        percent: res.reward.percent,
        amountCents: res.reward.amountCents ?? 0,
        freeShipping: res.reward.freeShipping ?? false,
        label: res.reward.label,
        level: res.reward.level,
      };
    }
    return {
      valid: false as const,
      reason: res.reason,
      message: res.message,
      code: res.reward?.code ?? data.code.trim().toUpperCase(),
    };
  });

// Name + phone are always required (HitPay payer + order contact). The postal
// fields are OPTIONAL at the schema level so digital-only carts (XP Boost
// Power-Ups) can check out with no address — physical orders re-require them in
// the handler once the cart is known to contain a shippable item.
const ShippingSchema = z.object({
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(30),
  shipping_address: z.string().trim().max(500).optional().nullable(),
  shipping_city: z.string().trim().max(120).optional().nullable(),
  shipping_postcode: z.string().trim().max(20).optional().nullable(),
  shipping_country: z.string().trim().max(80).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  reward_code: z.string().trim().min(2).max(40).optional().nullable(),
});

export const createOrderFromCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof ShippingSchema>) => ShippingSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // Load cart
    const { data: cart } = await supabase
      .from("carts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!cart?.id) throw new Error("Cart not found");

    const { data: items, error: itemsErr } = await supabase
      .from("cart_items")
      .select(
        "id, quantity, variant_id, product_variants:variant_id(stock, reserved, price_cents, size, color, products:product_id(id, slug, title, price_cents, currency, preorder, early_access_until, product_kind), product_packages:package_id(code, title, included_items, campaign_eligible))",
      )
      .eq("cart_id", cart.id);
    if (itemsErr) throw new Error(itemsErr.message);
    if (!items || items.length === 0) throw new Error("Your cart is empty");

    // Stock guard — refuse checkout if any item is out of stock.
    // available = stock - reserved (held by other in-flight checkouts). This is
    // a friendly pre-check; the authoritative, race-safe hold is the atomic
    // reserve_order_stock RPC called after the order rows exist (below).
    for (const it of items as any[]) {
      const available = (it.product_variants?.stock ?? 0) - (it.product_variants?.reserved ?? 0);
      const title = it.product_variants?.products?.title ?? "Item";
      const preorder = it.product_variants?.products?.preorder === true;
      if (
        it.product_variants?.products?.slug === "ilwir-obsidian-energy" &&
        !it.product_variants?.product_packages
      ) {
        throw new Error("This kit option is no longer available. Remove it and choose a package.");
      }
      if (!preorder && available <= 0) {
        throw new Error(`Out of stock: ${title}. Please remove it from your cart.`);
      }
      if (!preorder && it.quantity > available) {
        throw new Error(
          `Only ${available} left in stock for ${title}. Please reduce the quantity.`,
        );
      }
    }

    // Early-access gate — server-side enforcement of `store.earlyAccess48h`.
    // Non-members (free tier) cannot purchase products still in their member-only window.
    const tierResult = await resolveActiveMembershipTier(supabase, userId);
    if (!tierResult.ok) {
      try {
        const { error: auditErr } = await (supabaseAdmin.from("store_audit_log") as any).insert({
          actor: userId,
          action: "order_pricing_refused",
          entity: "order",
          entity_id: cart.id,
          after: {
            user_id: userId,
            cart_id: cart.id,
            reason: tierResult.reason,
            timestamp: new Date().toISOString(),
          },
        });
        if (auditErr) {
          console.warn("[createOrderFromCart] Failed to write store_audit_log entry", auditErr.message);
        }
      } catch (auditCatchErr) {
        console.warn("[createOrderFromCart] Failed to write audit log for membership refusal", auditCatchErr);
      }
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: Could not verify membership status (${tierResult.reason}). Order pricing refused to prevent incorrect charging.`,
      );
    }
    const tier = tierResult.tier;
    const memberDiscountPct = hasPerk(tier, "store.discount10")
      ? 10
      : hasPerk(tier, "store.discount5")
        ? 5
        : 0;
    const isMember = tier === "plus" || tier === "pro" || tier === "elite";
    if (!isMember) {
      for (const it of items as any[]) {
        const eau = it.product_variants?.products?.early_access_until as string | null | undefined;
        if (eau && new Date(eau).getTime() > Date.now()) {
          const title = it.product_variants?.products?.title ?? "This product";
          throw new Error(
            `MEMBERSHIP_REQUIRED: ${title} is in members-only early access. Upgrade to ILWIR+ to buy now.`,
          );
        }
      }
    }

    // Digital-only carts (every line is an XP Boost Power-Up) ship nothing, so
    // no postal address is collected. Physical / mixed carts re-require it here
    // — the schema left the postal fields optional for the digital path.
    const allDigital =
      (items as any[]).length > 0 &&
      (items as any[]).every(
        (it) => it.product_variants?.products?.product_kind === "power_up",
      );
    if (!allDigital) {
      const missing =
        !data.shipping_address?.trim() ||
        !data.shipping_city?.trim() ||
        !data.shipping_postcode?.trim();
      if (missing) {
        throw new Error("Shipping address, city and postcode are required for physical items.");
      }
    }

    const country = allDigital ? "MY" : resolveShippingRegion(data.shipping_country);

    // Validate reward code (one per order, not combinable). Covers both
    // XP-level rewards and admin-issued discount_codes (percent).
    let rewardCode: string | null = null;
    let rewardPercent: number | null = null;
    let rewardAmountCents = 0;
    let rewardFreeShipping = false;
    let discountCodeId: string | null = null;
    if (data.reward_code) {
      const cartSubtotal = (items as any[]).reduce(
        (a, it) =>
          a +
          (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) *
            it.quantity,
        0,
      );
      const res = await resolveRewardCode(
        supabase,
        userId,
        data.reward_code,
        cartSubtotal,
        STORE_CURRENCY,
      );
      if (!res.ok) throw new Error(res.message);
      rewardCode = res.reward.code;
      rewardPercent = res.reward.percent;
      rewardAmountCents = res.reward.amountCents ?? 0;
      rewardFreeShipping = res.reward.freeShipping ?? false;
      discountCodeId = res.discountCodeId ?? null;
    }

    // --- Bundle discount (server-computed, additive to reward code) ---
    // Sum line-cents per product_id, then for every active bundle whose
    // product_ids are ALL present, discount the sum of those lines by pct.
    // Highest-value bundle wins per cart (no stacking bundles).
    const lineByProduct = new Map<string, number>();
    for (const it of items as any[]) {
      const pid = it.product_variants?.products?.id as string | undefined;
      if (!pid) continue;
      const unit =
        it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0;
      lineByProduct.set(pid, (lineByProduct.get(pid) ?? 0) + unit * it.quantity);
    }
    let bundleDiscount = 0;
    const { data: bundles } = await supabaseAdmin
      .from("product_bundles")
      .select("id, product_ids, discount_pct, active")
      .eq("active", true);
    for (const b of (bundles ?? []) as any[]) {
      const ids: string[] = Array.isArray(b.product_ids) ? b.product_ids : [];
      if (ids.length < 2) continue;
      if (!ids.every((id) => lineByProduct.has(id))) continue;
      const sum = ids.reduce((a, id) => a + (lineByProduct.get(id) ?? 0), 0);
      const disc = Math.round((sum * Number(b.discount_pct)) / 100);
      if (disc > bundleDiscount) bundleDiscount = disc;
    }

    // --- First-purchase welcome discount (server-side, once per user ever) ---
    // Skip if the user already has any paid/shipped/delivered order.
    const SIGNUP_PCT = 10;
    let signupDiscount = 0;
    let signupPct: number | null = null;
    const { count: paidCount } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["paid", "shipped", "delivered"]);
    if ((paidCount ?? 0) === 0) {
      const subtotalPreview = (items as any[]).reduce(
        (a, it) =>
          a +
          (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) *
            it.quantity,
        0,
      );
      signupDiscount = Math.round((subtotalPreview * SIGNUP_PCT) / 100);
      signupPct = SIGNUP_PCT;
    }

    // Create draft order (reward populated up-front so the totals trigger discounts on item insert)
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        user_id: userId,
        status: "pending",
        shipping_name: data.shipping_name,
        shipping_phone: data.shipping_phone,
        shipping_address: data.shipping_address ?? null,
        shipping_city: data.shipping_city ?? null,
        shipping_postcode: data.shipping_postcode ?? null,
        shipping_country: country,
        notes: data.notes ?? null,
        currency: items[0].product_variants?.products?.currency ?? "MYR",
        reward_code: rewardCode,
        // FK to the admin discount_codes row (null for XP-level rewards). Lets the
        // orders_release_discount trigger give the use back if this order is later
        // abandoned/cancelled without ever completing.
        ...(discountCodeId ? { discount_code_id: discountCodeId } : {}),
        reward_percent: rewardPercent,
        // Deploy-order safety: only reference the amount/free-shipping columns
        // when such a code is actually applied. A code of those kinds can't
        // exist until migration 20260818160000 is applied, so normal checkouts
        // never touch the new columns even if the code deploys ahead of it.
        ...(rewardAmountCents > 0 ? { reward_amount_cents: rewardAmountCents } : {}),
        ...(rewardFreeShipping ? { reward_free_shipping: true } : {}),
        bundle_discount_cents: bundleDiscount,
        signup_discount_cents: signupDiscount,
        signup_discount_pct: signupPct,
        member_tier_snapshot: tier,
        member_discount_pct: memberDiscountPct,
      } as any)
      .select("id")
      .single();
    if (orderErr) throw new Error(orderErr.message);

    // Record whether this is real money or a sandbox test, so the admin can
    // tell a customer order from a QA one. Best-effort: never blocks checkout.
    await stampOrderPaymentMode(supabase, order.id);

    // Insert order items
    const rows = items.map((it: any) => ({
      order_id: order.id,
      variant_id: it.variant_id,
      quantity: it.quantity,
      unit_price_cents:
        it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0,
      product_title: it.product_variants?.products?.title ?? "",
      variant_label:
        [it.product_variants?.product_packages?.title, it.product_variants?.size]
          .filter(Boolean)
          .join(" / ") || null,
      package_snapshot: it.product_variants?.product_packages
        ? {
            code: it.product_variants.product_packages.code,
            title: it.product_variants.product_packages.title,
            included_items: it.product_variants.product_packages.included_items,
            campaign_eligible: it.product_variants.product_packages.campaign_eligible,
          }
        : null,
    }));
    const { error: oiErr } = await supabase.from("order_items").insert(rows);
    if (oiErr) {
      await supabaseAdmin.from("orders").delete().eq("id", order.id);
      throw new Error(oiErr.message);
    }

    // Atomic stock reservation — closes the concurrent-checkout oversell race
    // (specs/store-inventory-reservation). Per-line guarded UPDATE under a row
    // lock; if any line can't be held, the RPC RAISEs and no stock is reserved.
    // The pending order has no payment or side-effects yet, so on failure we
    // compensate by deleting it (order_items cascade) and surface a clear error.
    {
      const { error: reserveErr } = await supabase.rpc("reserve_order_stock", {
        _order_id: order.id,
      });
      if (reserveErr) {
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

    // Atomic admin discount-code redemption — closes the concurrent-checkout
    // OVER-REDEEM race (mirrors reserve_order_stock). The RPC does one guarded
    // UPDATE under a row lock, so two racers can never both claim the last slot.
    //  - claimed === true  → a slot was reserved; the order keeps discount_code_id
    //    so orders_release_discount gives it back if the order is later abandoned.
    //  - claimed === false → the cap was reached in the window between validation
    //    and now. Roll the order back cleanly (fires the stock-release trigger)
    //    and ask the buyer to retry without the code — never over-honor a cap.
    //  - RPC error         → best-effort fallback (accounting never LOSES a sale);
    //    the discount is honored but uncounted (safe under-count direction).
    if (discountCodeId) {
      // Cast: the RPC ships in migration 20260823180000; generated DB types lag
      // it until regenerated (same deploy-order-safe pattern as the new columns).
      const { data: claimed, error: redeemErr } = await (supabase.rpc as any)(
        "redeem_discount_code",
        { _code_id: discountCodeId },
      );
      if (redeemErr) {
        console.warn("[createOrderFromCart] redeem_discount_code failed", redeemErr.message);
      } else if (claimed === false) {
        // Clear the FK in the same UPDATE so the release trigger does NOT give
        // back a use we never claimed; cancelling still releases the reserved stock.
        await supabaseAdmin
          .from("orders")
          .update({ status: "cancelled", discount_code_id: null } as never)
          .eq("id", order.id);
        throw new Error(
          "Sorry — this promo code just reached its limit. Please remove it and try again.",
        );
      }
    }

    // ============================================================
    // STORE PASS H — apply automated AOV boosters server-side
    // (volume tier discount, GWP free-gift item, Barakah contribution).
    // Values are RE-COMPUTED here from DB rows; client-sent hints are
    // never trusted.
    // ============================================================
    const evalRow: any = {
      user_id: userId,
      order_id: order.id,
      cart_id: cart.id,
      source: "checkout",
      subtotal_cents: 0,
      gwp_offer_id: null,
      gwp_reached: false,
      gwp_gift_variant_id: null,
      barakah_cents: 0,
      volume_discount_cents: 0,
      applied_tiers: [] as any,
      context: {} as any,
    };
    /**
     * Carried out of the try/catch below on purpose.
     *
     * That catch swallows everything into a console.warn, which is right for a
     * gift-item or a Barakah contribution failing - the sale should still
     * complete. It is wrong for a discount: the cart has already shown this
     * number to the customer, so failing to apply it means charging more than
     * they agreed to. Price failures must escape the catch.
     */
    let volumeToPersist = 0;
    try {
      const { computeVolumeDiscount, computeGwpState } = await import("@/lib/store-offers");

      const [gwpRes, tiersRes] = await Promise.all([
        supabaseAdmin
          .from("store_gwp_offers")
          .select(
            "id, active, title, reward_type, threshold_cents, currency, gift_product_id, gift_variant_id, gift_variant_rotation, barakah_amount_cents, copy_progress, copy_unlocked",
          )
          .eq("active", true)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from("store_volume_tiers")
          .select("id, product_id, min_qty, discount_pct, active")
          .eq("active", true),
      ]);

      const linesForVolume = Array.from(lineByProduct.entries()).map(([pid, cents]) => {
        const qty = (items as any[])
          .filter((it) => it.product_variants?.products?.id === pid)
          .reduce((a, it) => a + it.quantity, 0);
        return {
          product_id: pid,
          product_title:
            (items as any[]).find((it) => it.product_variants?.products?.id === pid)
              ?.product_variants?.products?.title ?? null,
          quantity: qty,
          line_cents: cents,
        };
      });

      const volume = computeVolumeDiscount(linesForVolume, tiersRes.data ?? []);
      // Persisted authoritatively, and NOT inside this block's catch — see the
      // rethrow below. The previous write went through the request-scoped
      // client with its error unread, so a rejected discount was
      // indistinguishable from an applied one.
      volumeToPersist = volume.discount_cents;
      evalRow.volume_discount_cents = volume.discount_cents;
      evalRow.applied_tiers = volume.applied as any;

      const subtotalPreview = (items as any[]).reduce(
        (a, it) =>
          a +
          (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) *
            it.quantity,
        0,
      );
      evalRow.subtotal_cents = subtotalPreview;

      const gwpState = computeGwpState(subtotalPreview, (gwpRes.data as any) ?? null);
      if (gwpState.active) {
        evalRow.gwp_offer_id = gwpState.offer.id;
        evalRow.gwp_reached = gwpState.reached;
      }
      if (gwpState.active && gwpState.reached) {
        const offer: any = gwpState.offer;
        if (offer.reward_type === "product" && offer.gift_product_id) {
          // Priority: rotation list (pick first in-stock; deterministic
          // per order via id hash) → pinned gift_variant_id → cheapest
          // in-stock variant of the gift product.
          let variantId: string | null = null;
          let variantTitle = "ILWIR gift";
          let variantLabel: string | null = null;
          const rotation: string[] = Array.isArray(offer.gift_variant_rotation)
            ? offer.gift_variant_rotation
            : [];
          if (rotation.length > 0) {
            const { data: rv } = await supabaseAdmin
              .from("product_variants")
              .select("id, size, color, stock, products:product_id(title)")
              .in("id", rotation)
              .gt("stock", 0);
            const pool = (rv ?? []) as any[];
            if (pool.length > 0) {
              // Deterministic rotation: hash order.id chars mod pool.length
              const seed = String(order.id)
                .split("")
                .reduce((a, c) => a + c.charCodeAt(0), 0);
              const pick = pool[seed % pool.length];
              variantId = pick.id;
              variantTitle = pick.products?.title ?? variantTitle;
              variantLabel = [pick.size, pick.color].filter(Boolean).join(" / ") || null;
            }
          }
          if (!variantId && offer.gift_variant_id) {
            const { data: v } = await supabaseAdmin
              .from("product_variants")
              .select("id, size, color, stock, products:product_id(title)")
              .eq("id", offer.gift_variant_id)
              .maybeSingle();
            if (v && (v as any).stock > 0) {
              variantId = (v as any).id;
              variantTitle = (v as any).products?.title ?? variantTitle;
              variantLabel =
                [(v as any).size, (v as any).color].filter(Boolean).join(" / ") || null;
            }
          }
          if (!variantId) {
            const { data: v } = await supabaseAdmin
              .from("product_variants")
              .select("id, size, color, stock, products:product_id(title)")
              .eq("product_id", offer.gift_product_id)
              .gt("stock", 0)
              .order("price_cents", { ascending: true })
              .limit(1)
              .maybeSingle();
            if (v) {
              variantId = (v as any).id;
              variantTitle = (v as any).products?.title ?? variantTitle;
              variantLabel =
                [(v as any).size, (v as any).color].filter(Boolean).join(" / ") || null;
            }
          }
          if (variantId) {
            // Idempotent: unique partial index on order_items
            // (order_id, variant_id) WHERE unit_price_cents=0 AND
            // product_title LIKE '🎁 Free gift:%' prevents duplicate rows
            // when checkout is retried for the same order+gift variant.
            const { error: giftErr } = await supabase.from("order_items").insert({
              order_id: order.id,
              variant_id: variantId,
              quantity: 1,
              unit_price_cents: 0,
              product_title: `🎁 Free gift: ${variantTitle}`,
              variant_label: variantLabel,
            });
            if (giftErr && !/duplicate key|unique/i.test(giftErr.message)) {
              throw new Error(giftErr.message);
            }
            await supabase.from("orders").update({ gwp_offer_id: offer.id }).eq("id", order.id);
            evalRow.gwp_gift_variant_id = variantId;
          }
        } else if (offer.reward_type === "barakah") {
          const amount = Number(offer.barakah_amount_cents ?? 0);
          if (amount > 0) {
            await supabase
              .from("orders")
              .update({
                gwp_offer_id: offer.id,
                barakah_contribution_cents: amount,
              })
              .eq("id", order.id);
            await supabaseAdmin
              .from("barakah_fund_ledger")
              .insert({
                user_id: userId,
                order_id: order.id,
                offer_id: offer.id,
                amount_cents: amount,
                currency: offer.currency ?? "MYR",
                source: "gwp_offer",
              })
              .then(
                () => {},
                () => {},
              );
            evalRow.barakah_cents = amount;
          }
        }
      }
    } catch (e) {
      console.warn("[STORE PASS H] applying offers failed:", (e as Error).message);
      evalRow.context = { ...evalRow.context, error: (e as Error).message };
    }

    // Outside the catch: a price the customer was shown must land, or the
    // checkout stops. persistVolumeDiscount reads the row back, because
    // orders_discount_change_recompute fires on this column and an accepted
    // write a trigger then overrode is still a failure.
    await persistVolumeDiscount(order.id, volumeToPersist);

    // Best-effort audit row for admin troubleshooting. Idempotent on
    // (order_id, idempotency_key) so a checkout replay for the same order
    // never appends a duplicate audit row.
    try {
      evalRow.idempotency_key = `checkout:${order.id}`;
      await supabaseAdmin.from("store_offer_evaluations").upsert(evalRow, {
        onConflict: "order_id,idempotency_key",
        ignoreDuplicates: true,
      });
    } catch {
      /* audit failures never block checkout */
    }

    // Clear cart
    await supabase.from("cart_items").delete().eq("cart_id", cart.id);

    // Re-fetch with totals (set by trigger)
    const { data: full } = await supabase.from("orders").select("*").eq("id", order.id).single();

    // Analytics: reward_code_applied (best-effort, never blocks order creation)
    if (rewardCode && rewardPercent && full) {
      await supabaseAdmin
        .from("analytics_events")
        .insert({
          name: "reward_code_applied",
          user_id: userId,
          props: {
            code: rewardCode,
            percent: rewardPercent,
            order_subtotal: full.subtotal_cents,
            order_id: full.id,
          },
        })
        .then(
          () => {},
          () => {},
        );
    }

    // Money-path funnel: decisive server-side checkout_start.
    if (full) {
      const { recordStoreEvent } = await import("@/lib/store-events.server");
      await recordStoreEvent({
        event: "checkout_start",
        order_id: full.id,
        user_id: userId,
        amount_cents: full.total_cents ?? full.subtotal_cents ?? 0,
        currency: full.currency ?? "MYR",
        mode: paymentLedgerMode(),
        event_id: full.id, // one checkout_start per order
      });
    }

    return full;
  });

export const getMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("orders")
      .select(
        // Projection gap: `tracking_number` was never selected, so a customer
        // whose order had shipped could not see that anywhere in the app — the
        // list rendered "SHIPPED" and nothing else. The parcel details live in
        // columns this query has to actually ask for.
        "id, status, total_cents, member_discount_cents, currency, created_at, tracking_number, order_items(id, quantity, product_title, variant_label, unit_price_cents)",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = data ?? [];

    // carrier / tracking_url arrive with migration 20260828170000. Naming a
    // column that does not exist yet makes Postgres reject the WHOLE statement
    // (42703), which would blank the customer's orders page — so they are read
    // in a second, tolerant pass instead of widening the query above.
    const ids = rows.map((r: any) => r.id).filter(Boolean);
    if (ids.length) {
      const { data: shipments, error: shipErr } = await supabase
        .from("orders")
        .select("id, carrier, tracking_url")
        .in("id", ids);
      if (!shipErr && shipments) {
        const byId = new Map(shipments.map((sRow: any) => [sRow.id, sRow]));
        return rows.map((r: any) => ({
          ...r,
          carrier: (byId.get(r.id) as any)?.carrier ?? null,
          tracking_url: (byId.get(r.id) as any)?.tracking_url ?? null,
        }));
      }
    }
    return rows;
  });

export const getOrderDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: order, error } = await supabase
      .from("orders")
      .select(
        "*, order_items(*), payments(id, provider, status, amount_cents, currency, provider_ref, created_at)",
      )
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) throw new Error("Order not found");
    return order;
  });

export const submitDuitNowProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; receipt_path: string }) =>
    z.object({ order_id: z.string().uuid(), receipt_path: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: order } = await supabase
      .from("orders")
      .select("id, total_cents, currency, user_id")
      .eq("id", data.order_id)
      .maybeSingle();
    if (!order || order.user_id !== userId) throw new Error("Order not found");

    const { data: paymentRow, error: payErr } = await supabase
      .from("payments")
      .insert({
        user_id: userId,
        order_id: order.id,
        provider: "duitnow",
        amount_cents: order.total_cents,
        currency: order.currency,
        status: "pending_review",
        provider_ref: data.receipt_path,
      })
      .select("id")
      .single();
    if (payErr) throw new Error(payErr.message);

    const { error: oErr } = await supabase
      .from("orders")
      .update({ status: "pending_review" })
      .eq("id", order.id);
    if (oErr) throw new Error(oErr.message);

    // Audit trail: receipt submission
    await supabaseAdmin.from("payment_audit_logs").insert({
      payment_id: paymentRow?.id ?? null,
      actor_id: userId,
      action: "receipt_submitted",
      previous_status: "pending",
      new_status: "pending_review",
      reason: `duitnow receipt ${data.receipt_path}`,
    } as any);

    // Notify the customer in-app
    await supabaseAdmin.rpc("create_notification", {
      _user_id: userId,
      _type: "payment_submitted",
      _title: "Receipt received — pending review",
      _body: "We've received your DuitNow receipt. We'll confirm your order shortly.",
      _link: `/orders`,
    });

    // Notify all admins
    const { data: admins } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    for (const a of admins ?? []) {
      await supabaseAdmin.rpc("create_notification", {
        _user_id: a.user_id,
        _type: "payment_to_review",
        _title: "New DuitNow receipt to review",
        _body: `Order ${order.id.slice(0, 8)} is awaiting verification.`,
        _link: `/admin/payments`,
      });
    }

    const { data: dep } = await supabaseAdmin
      .from("store_deployment")
      .select("whatsapp_order_number")
      .eq("id", true)
      .maybeSingle();
    return { ok: true, whatsapp_number: dep?.whatsapp_order_number ?? null };
  });

export const startHitpayCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string }) => z.object({ order_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context as any;
    const { data: order } = await supabase
      .from("orders")
      .select("*")
      .eq("id", data.order_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!order) throw new Error("Order not found");

    const mode = resolveHitpayMode();
    // Fail closed here rather than at HitPay: the resolver picks the credential
    // pair that belongs to this mode, so a mode flip can never send a customer
    // to a payment page authenticated with the other environment's key.
    const { apiKey, salt } = assertHitpayReady(mode);
    void salt; // verification-side secret; not sent on the create call

    const customerEmail =
      (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ??
      "";
    if (!customerEmail) throw new Error("Email required to start payment");

    const base = hitpayPaymentRequestsUrl(mode);

    const origin = resolveAppOrigin();

    const body = new URLSearchParams({
      amount: (order.total_cents / 100).toFixed(2),
      currency: order.currency || "MYR",
      reference_number: order.id,
      redirect_url: `${origin}/checkout/success?order_id=${order.id}`,
      webhook: `${origin}/api/public/webhooks/hitpay`,
      name: order.shipping_name || "ILWIR Order",
      email: customerEmail.trim().toLowerCase(),
      phone: order.shipping_phone || "",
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
    if (!res.ok) {
      console.error("HitPay create failed", json);
      throw new Error(json?.message || "Failed to start payment");
    }
    // Save pending payment. Server-authored on the customer's behalf, so it goes
    // through the admin client and its failure is audited rather than swallowed:
    // the previous request-scoped insert never read `error`, which is why every
    // 2026-09-02/03 order reached HitPay with no payments row behind it.
    await recordPendingPayment({
      orderId: order.id,
      userId,
      provider: "hitpay",
      providerRef: json.id,
      amountCents: order.total_cents,
      currency: order.currency,
    });
    return {
      url: json.url as string,
      id: json.id as string,
      // Additional fields so the store checkout can render the shared
      // HitPayEmbed drop-in (same shape as startFlexEntryCheckout).
      payment_request_id: json.id as string,
      order_id: order.id as string,
      mode,
    };
  });
