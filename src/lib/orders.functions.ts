import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const getReceiptUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; ext?: string }) =>
    z
      .object({
        order_id: z.string().uuid(),
        ext: z.string().regex(/^(png|jpe?g|heic|heif)$/i).default("jpg"),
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
  const { data } = supabaseAdmin.storage
    .from("store-assets")
    .getPublicUrl("duitnow-qr.png");
  return { url: data.publicUrl ? `${data.publicUrl}?v=${Date.now()}` : null };
});

const ShippingSchema = z.object({
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(30),
  shipping_address: z.string().trim().min(5).max(500),
  shipping_city: z.string().trim().min(2).max(120),
  shipping_postcode: z.string().trim().min(3).max(20),
  shipping_country: z.string().trim().min(2).max(80).default("Malaysia"),
  notes: z.string().max(500).optional().nullable(),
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
        "id, quantity, variant_id, product_variants:variant_id(stock, price_cents, size, color, products:product_id(title, price_cents, currency))",
      )
      .eq("cart_id", cart.id);
    if (itemsErr) throw new Error(itemsErr.message);
    if (!items || items.length === 0) throw new Error("Your cart is empty");

    // Stock guard — refuse checkout if any item is out of stock
    for (const it of items as any[]) {
      const available = it.product_variants?.stock ?? 0;
      const title = it.product_variants?.products?.title ?? "Item";
      if (available <= 0) {
        throw new Error(`Out of stock: ${title}. Please remove it from your cart.`);
      }
      if (it.quantity > available) {
        throw new Error(
          `Only ${available} left in stock for ${title}. Please reduce the quantity.`,
        );
      }
    }

    const country = data.shipping_country.toLowerCase().includes("malays") ? "MY" : "INTL";

    // Create draft order
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        user_id: userId,
        status: "pending",
        shipping_name: data.shipping_name,
        shipping_phone: data.shipping_phone,
        shipping_address: data.shipping_address,
        shipping_city: data.shipping_city,
        shipping_postcode: data.shipping_postcode,
        shipping_country: country,
        notes: data.notes ?? null,
        currency: items[0].product_variants?.products?.currency ?? "MYR",
      })
      .select("id")
      .single();
    if (orderErr) throw new Error(orderErr.message);

    // Insert order items
    const rows = items.map((it: any) => ({
      order_id: order.id,
      variant_id: it.variant_id,
      quantity: it.quantity,
      unit_price_cents:
        it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0,
      product_title: it.product_variants?.products?.title ?? "",
      variant_label: [it.product_variants?.size, it.product_variants?.color]
        .filter(Boolean)
        .join(" / ") || null,
    }));
    const { error: oiErr } = await supabase.from("order_items").insert(rows);
    if (oiErr) throw new Error(oiErr.message);

    // Clear cart
    await supabase.from("cart_items").delete().eq("cart_id", cart.id);

    // Re-fetch with totals (set by trigger)
    const { data: full } = await supabase
      .from("orders")
      .select("*")
      .eq("id", order.id)
      .single();

    return full;
  });

export const getMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("orders")
      .select("id, status, total_cents, currency, created_at, order_items(id, quantity, product_title, variant_label, unit_price_cents)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getOrderDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: order, error } = await supabase
      .from("orders")
      .select("*, order_items(*), payments(id, provider, status, amount_cents, currency, provider_ref, created_at)")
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

    const { data: paymentRow, error: payErr } = await supabase.from("payments").insert({
      user_id: userId,
      order_id: order.id,
      provider: "duitnow",
      amount_cents: order.total_cents,
      currency: order.currency,
      status: "pending_review",
      provider_ref: data.receipt_path,
    }).select("id").single();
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
  .inputValidator((d: { order_id: string }) =>
    z.object({ order_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: order } = await supabase
      .from("orders")
      .select("*")
      .eq("id", data.order_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!order) throw new Error("Order not found");

    const apiKey = process.env.HITPAY_API_KEY;
    const mode = (process.env.HITPAY_MODE ?? "sandbox").toLowerCase();
    if (!apiKey) throw new Error("HitPay is not configured");

    const base =
      mode === "live"
        ? "https://api.hit-pay.com/v1/payment-requests"
        : "https://api.sandbox.hit-pay.com/v1/payment-requests";

    const origin =
      process.env.PUBLIC_APP_ORIGIN ||
      `https://id-preview--${process.env.VITE_SUPABASE_PROJECT_ID ?? ""}.lovable.app`;

    const body = new URLSearchParams({
      amount: (order.total_cents / 100).toFixed(2),
      currency: order.currency || "MYR",
      reference_number: order.id,
      redirect_url: `${origin}/checkout/success?order_id=${order.id}`,
      webhook: `${origin}/api/public/webhooks/hitpay`,
      name: order.shipping_name || "ILWIR Order",
      email: "",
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
    // Save pending payment
    await supabase.from("payments").insert({
      user_id: userId,
      order_id: order.id,
      provider: "hitpay",
      amount_cents: order.total_cents,
      currency: order.currency,
      status: "pending",
      provider_ref: json.id,
    });
    return { url: json.url as string, id: json.id as string };
  });
